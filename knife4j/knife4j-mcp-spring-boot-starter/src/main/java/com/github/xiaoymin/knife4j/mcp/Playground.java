package com.github.xiaoymin.knife4j.mcp;

import static com.github.xiaoymin.knife4j.mcp.McpGateway.JSON;

import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.*;
import java.io.*;
import java.net.URI;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

final class Playground implements AutoCloseable {
  final McpGateway gateway;
  final TraceRedactor redactor;
  final ModelClient modelClient = new ModelClient();
  final ExecutorService workers = Executors.newVirtualThreadPerTaskExecutor();
  final ScheduledExecutorService clock = Executors.newSingleThreadScheduledExecutor();
  final Map<String, Session> sessions = new HashMap<>();
  final Semaphore slots;
  final Duration ttl;

  Playground(McpGateway gateway) {
    this.gateway = gateway;
    this.redactor = new TraceRedactor(gateway.settings);
    var policy = gateway.settings.mcp().playground();
    if (policy.maxConcurrentRuns() < 1
        || policy.maxConcurrentRuns() > 64
        || policy.maxSteps() < 1
        || policy.maxSteps() > 32
        || policy.maxToolCalls() < 1
        || policy.maxToolCalls() > 128
        || policy.runTimeout().isNegative()
        || policy.runTimeout().isZero()
        || policy.runTimeout().compareTo(Duration.ofMinutes(10)) > 0
        || policy.sessionTtl().isNegative()
        || policy.sessionTtl().isZero())
      throw new IllegalArgumentException("Invalid Playground limits");
    ttl = policy.sessionTtl();
    slots = new Semaphore(policy.maxConcurrentRuns());
    clock.scheduleWithFixedDelay(this::expire, 30, 30, TimeUnit.SECONDS);
  }

  static class Session {
    final String id = UUID.randomUUID().toString(), owner, group;
    final List<Run> runs = new ArrayList<>();
    ArrayNode messages = JSON.createArrayNode();
    Instant touched = Instant.now();

    Session(String owner, String group) {
      this.owner = owner;
      this.group = group;
    }
  }

  static class Run {
    final String id = UUID.randomUUID().toString(), sessionId, message, model;
    final Map<String, Instant> spanStarts = new HashMap<>();
    final Map<String, String> currentSpans = new HashMap<>();
    long retainedBytes;
    final TraceRedactor redactor;
    final Duration timeout;
    final List<ObjectNode> events = new ArrayList<>(), raw = new ArrayList<>();
    volatile String state = "running";
    volatile boolean stopped;
    volatile Thread worker;
    InputStream stream;
    CompletableFuture<Boolean> approval;
    String awaiting;

    Run(TraceRedactor redactor, String sessionId, String message, String model, Duration timeout) {
      this.redactor = redactor;
      this.sessionId = sessionId;
      this.message = message;
      this.model = model;
      this.timeout = timeout;
    }

    synchronized void event(String type, Object data) {
      if (events.size() >= 4096 && !type.startsWith("run."))
        throw new IllegalStateException("Run event limit");
      Instant now = Instant.now();
      String category = type.substring(0, type.indexOf('.'));
      if (type.endsWith(".started")) {
        String span = category.equals("run") ? id : category + "-" + (events.size() + 1);
        currentSpans.put(category, span);
        spanStarts.put(span, now);
      }
      String span =
          currentSpans.getOrDefault(
              category, category.equals("message") ? currentSpans.getOrDefault("model", id) : id);
      ObjectNode e =
          JSON.createObjectNode()
              .put("seq", events.size() + 1)
              .put("type", type)
              .put("timestamp", now.toString())
              .put("runId", id)
              .put("sessionId", sessionId)
              .put("spanId", span);
      if (!span.equals(id)) e.put("parentSpanId", id);
      if (type.endsWith(".finished") || type.endsWith(".failed") || type.endsWith(".cancelled")) {
        if (spanStarts.containsKey(span))
          e.put("durationMs", Duration.between(spanStarts.get(span), now).toMillis());
      }
      e.set("data", redactor.redact(JSON.valueToTree(data)));
      if (!type.startsWith("run.")) reserve(e);
      events.add(e);
      notifyAll();
    }

    synchronized void reserve(JsonNode data) {
      retainedBytes += data.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8).length;
      if (retainedBytes > 2 * 1024 * 1024)
        throw new IllegalArgumentException("Run data limit reached");
    }

    synchronized ObjectNode exchange(URI uri, JsonNode body) {
      ObjectNode e =
          JSON.createObjectNode().put("url", uri.toString()).put("index", raw.size() + 1);
      e.set("request", redactor.redact(body));
      reserve(e);
      raw.add(e);
      return e;
    }

    synchronized void attach(InputStream s) throws IOException {
      if (stopped) {
        s.close();
        throw new InterruptedIOException();
      }
      stream = s;
    }

    synchronized void detach() {
      stream = null;
    }

    synchronized void stop() {
      if (done()) return;
      stopped = true;
      if (approval != null) approval.complete(false);
      if (worker != null) worker.interrupt();
      if (stream != null)
        try {
          stream.close();
        } catch (IOException ignored) {
        }
    }

    boolean done() {
      return Set.of("finished", "failed", "cancelled").contains(state);
    }

    synchronized void finish(String status, String error) {
      state = status;
      event("run." + status, Map.of("message", error));
    }

    synchronized void approve(String call, boolean allow) {
      if (approval == null || !Objects.equals(call, awaiting) || !approval.complete(allow))
        throw new IllegalArgumentException("No matching pending tool call");
    }

    void confirm(String id, String name, ObjectNode args) throws Exception {
      CompletableFuture<Boolean> gate = new CompletableFuture<>();
      synchronized (this) {
        approval = gate;
        awaiting = id;
        state = "approval";
        event("tool.approval.required", Map.of("id", id, "name", name, "arguments", args));
      }
      try {
        if (!gate.get(timeout.toMillis(), TimeUnit.MILLISECONDS))
          throw new IllegalArgumentException("Tool call declined");
      } finally {
        synchronized (this) {
          approval = null;
          awaiting = null;
          state = "running";
        }
      }
    }
  }

  synchronized Session create(String owner, String group) {
    gateway.group(group);
    expire();
    if (sessions.size() >= 64)
      throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Session limit");
    var s = new Session(owner, group);
    sessions.put(s.id, s);
    return s;
  }

  synchronized Session session(String owner, String id) {
    var s = sessions.get(id);
    if (s == null || !s.owner.equals(owner)) throw new NoSuchElementException();
    s.touched = Instant.now();
    return s;
  }

  synchronized Run run(String owner, String id) {
    return sessions.values().stream()
        .filter(s -> s.owner.equals(owner))
        .flatMap(s -> s.runs.stream())
        .filter(r -> r.id.equals(id))
        .findFirst()
        .orElseThrow();
  }

  synchronized void delete(String owner, String id) {
    var s = session(owner, id);
    s.runs.forEach(Run::stop);
    sessions.remove(id);
  }

  synchronized void expire() {
    sessions
        .values()
        .removeIf(
            s ->
                s.touched.plus(ttl).isBefore(Instant.now()) && s.runs.stream().allMatch(Run::done));
  }

  synchronized Run start(Session s, String message, String modelId) {
    if (message == null || message.isBlank() || message.length() > 16000)
      throw new IllegalArgumentException("Invalid message");
    if (s.runs.size() >= 12 || s.runs.stream().anyMatch(r -> !r.done()))
      throw new ResponseStatusException(
          HttpStatus.CONFLICT, "Start a new conversation or wait for the active run");
    var model =
        gateway.settings.mcp().models().stream()
            .filter(m -> m.id().equals(modelId))
            .findFirst()
            .orElseThrow();
    if (!slots.tryAcquire())
      throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Concurrent run limit");
    var r =
        new Run(
            redactor, s.id, message, model.id(), gateway.settings.mcp().playground().runTimeout());
    s.runs.add(r);
    var timer = clock.schedule(r::stop, r.timeout.toMillis(), TimeUnit.MILLISECONDS);
    workers.execute(
        () -> {
          r.worker = Thread.currentThread();
          r.event("run.started", Map.of("model", model.id()));
          try {
            execute(s, r, model);
          } catch (Exception e) {
            r.finish(
                r.stopped ? "cancelled" : "failed",
                e instanceof IllegalArgumentException
                    ? Objects.toString(e.getMessage(), "Invalid arguments")
                    : e instanceof IOException
                            && e.getMessage() != null
                            && e.getMessage().startsWith("Model HTTP")
                        ? e.getMessage()
                        : "Upstream request failed");
          } finally {
            timer.cancel(false);
            slots.release();
            r.worker = null;
          }
        });
    return r;
  }

  record Tool(McpSettings.Server server, JsonNode definition) {}

  private void execute(Session s, Run r, McpSettings.Model model) throws Exception {
    if (r.stopped) throw new InterruptedException();
    r.event("discovery.started", Map.of("groupId", s.group));
    var sources = new LinkedHashMap<String, String>();
    var catalog = new LinkedHashMap<String, Tool>();
    var functions = JSON.createArrayNode();
    for (var listing : gateway.list(s.group, "tools")) {
      sources.put(listing.serverId(), listing.source());
      if (listing.status().equals("discovery_error")) throw new IOException("Discovery failed");
      for (var tool : listing.items()) {
        String name = tool.path("name").asText();
        String alias =
            name.matches("[a-zA-Z0-9_-]{1,64}") && !catalog.containsKey(name)
                ? name
                : "tool_"
                    + UUID.nameUUIDFromBytes(
                            (listing.serverId() + ":" + name)
                                .getBytes(java.nio.charset.StandardCharsets.UTF_8))
                        .toString()
                        .replace("-", "");
        if (catalog.putIfAbsent(alias, new Tool(gateway.server(s.group, listing.serverId()), tool))
                != null
            || catalog.size() > 128)
          throw new IllegalArgumentException("Tool catalog limit or alias collision");
        var f =
            functions
                .addObject()
                .put("type", "function")
                .putObject("function")
                .put("name", alias)
                .put("description", tool.path("description").asText());
        f.set("parameters", tool.path("inputSchema"));
      }
    }
    r.event("discovery.finished", Map.of("count", catalog.size(), "sources", sources));
    ArrayNode messages = s.messages.deepCopy();
    messages.addObject().put("role", "user").put("content", r.message);
    var policy = gateway.settings.mcp().playground();
    int count = 0;
    for (int step = 1; step <= policy.maxSteps(); step++) {
      if (r.stopped) throw new InterruptedException();
      r.event("model.started", Map.of("model", model.id(), "step", step));
      var answer = modelClient.complete(model, messages, functions, r);
      messages.add(answer);
      if (r.stopped) throw new InterruptedException();
      if (answer.path("tool_calls").isEmpty()) {
        r.event("message.finished", Map.of("text", answer.path("content").asText("")));
        s.messages = messages;
        r.finish("finished", "");
        return;
      }
      var callIds = new HashSet<String>();
      for (var call : answer.path("tool_calls")) {
        if (++count > policy.maxToolCalls())
          throw new IllegalArgumentException("Tool call limit exceeded");
        String id = call.path("id").asText(), alias = call.path("function").path("name").asText();
        var binding = catalog.get(alias);
        if (id.isBlank() || !callIds.add(id) || binding == null)
          throw new IllegalArgumentException("Invalid tool call");
        var parsed =
            JSON.reader()
                .with(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
                .readTree(call.path("function").path("arguments").asText());
        if (!(parsed instanceof ObjectNode args))
          throw new IllegalArgumentException("Expected a JSON object");
        McpGateway.validate(binding.definition, args);
        String name = binding.definition.path("name").asText();
        if (!binding.server.autoApproveTools().contains(name)) r.confirm(id, name, args);
        if (r.stopped) throw new InterruptedException();
        long began = System.nanoTime();
        r.event(
            "tool.started",
            Map.of("id", id, "serverId", binding.server.id(), "name", name, "arguments", args));
        JsonNode result;
        try {
          result = gateway.invoke(binding.server, "tools", name, args);
        } catch (RuntimeException ex) {
          r.event("tool.failed", Map.of("id", id, "name", name));
          throw ex;
        }
        var content = JSON.createArrayNode();
        for (var part : result.path("content")) {
          if ("text".equals(part.path("type").asText())) content.add(part);
          else content.addObject().put("type", part.path("type").asText()).put("omitted", true);
        }
        String value =
            JSON.writeValueAsString(
                result.hasNonNull("structuredContent") ? result.get("structuredContent") : content);
        if (result.path("isError").asBoolean())
          value = JSON.createObjectNode().put("isError", true).put("detail", value).toString();
        if (value.length() > 65536)
          throw new IllegalArgumentException("Tool result exceeds model input limit");
        r.event(
            "tool.finished",
            Map.of(
                "id",
                id,
                "name",
                name,
                "result",
                result,
                "durationMs",
                (System.nanoTime() - began) / 1000000));
        messages.addObject().put("role", "tool").put("tool_call_id", id).put("content", value);
      }
    }
    throw new IllegalArgumentException("Model step limit exceeded");
  }

  public synchronized void close() {
    sessions.values().forEach(s -> s.runs.forEach(Run::stop));
    clock.shutdownNow();
    workers.shutdownNow();
  }
}
