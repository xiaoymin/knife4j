package com.github.xiaoymin.knife4j.mcp;

import static com.github.xiaoymin.knife4j.mcp.McpGateway.JSON;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.*;
import jakarta.servlet.http.HttpSession;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.regex.*;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@RestController
@RequestMapping("/knife4j/mcp")
class McpEndpoint {
  private final McpGateway gateway;
  private final Playground agent;

  McpEndpoint(McpGateway gateway, Playground agent) {
    this.gateway = gateway;
    this.agent = agent;
  }

  private void debug() {
    if (!gateway.settings.available() || !gateway.settings.mcp().debugEnabled())
      throw new ResponseStatusException(HttpStatus.FORBIDDEN);
  }

  private void playground() {
    debug();
    if (!gateway.settings.playgroundEnabled())
      throw new ResponseStatusException(HttpStatus.FORBIDDEN);
  }

  @GetMapping("/groups")
  Object groups() {
    return Map.of(
        "groups",
        gateway.settings.mcp().groups().stream()
            .map(
                g ->
                    Map.of(
                        "id",
                        g.id(),
                        "name",
                        g.name(),
                        "servers",
                        g.servers().stream()
                            .map(s -> Map.of("id", s.id(), "protocolVersion", s.protocolVersion()))
                            .toList()))
            .toList(),
        "debug",
        gateway.settings.mcp().debugEnabled(),
        "playground",
        gateway.settings.playgroundEnabled());
  }

  @GetMapping("/groups/{group}/{kind:tools|prompts|resources|templates|capabilities}")
  Object list(@PathVariable String group, @PathVariable String kind) {
    return JSON.convertValue(gateway.list(group, kind), List.class);
  }

  @PostMapping("/groups/{group}/refresh")
  void refresh(@PathVariable String group) {
    gateway.refresh(group);
  }

  @GetMapping("/models")
  Object models() {
    playground();
    return gateway.settings.mcp().models().stream()
        .map(
            m ->
                Map.of(
                    "id",
                    m.id(),
                    "name",
                    m.name(),
                    "selected",
                    m.id().equals(gateway.settings.mcp().playground().defaultModel())))
        .toList();
  }

  record Call(
      String serverId,
      String name,
      Map<String, Object> arguments,
      Boolean confirmed,
      String template) {}

  @PostMapping(
      value = {
        "/groups/{group}/tools/call",
        "/groups/{group}/prompts/get",
        "/groups/{group}/resources/read"
      },
      consumes = "application/json")
  Object execute(
      @PathVariable String group,
      @RequestBody Call call,
      jakarta.servlet.http.HttpServletRequest req) {
    debug();
    long start = System.nanoTime();
    String kind =
        req.getServletPath().endsWith("/call")
            ? "tools"
            : req.getServletPath().endsWith("/get") ? "prompts" : "resources";
    var server = gateway.server(group, call.serverId());
    ObjectNode args =
        call.arguments() == null ? JSON.createObjectNode() : JSON.valueToTree(call.arguments());
    if (args.toString().length() > 65536) throw new IllegalArgumentException("Arguments too large");
    boolean template = kind.equals("resources") && call.template() != null;
    String key = template ? "uriTemplate" : kind.equals("resources") ? "uri" : "name";
    String name = template ? call.template() : call.name();
    var definition =
        gateway.list(group, template ? "templates" : kind).stream()
            .filter(l -> l.serverId().equals(server.id()))
            .flatMap(l -> l.items().stream())
            .filter(i -> i.path(key).asText().equals(name))
            .findFirst()
            .orElseThrow();
    if (kind.equals("tools")) {
      McpGateway.validate(definition, args);
      if (!server.autoApproveTools().contains(name) && !Boolean.TRUE.equals(call.confirmed()))
        throw new ResponseStatusException(HttpStatus.CONFLICT, "Tool confirmation required");
    }
    String target = name;
    if (template) {
      var matcher = Pattern.compile("\\{([a-zA-Z_][a-zA-Z0-9_]*)}").matcher(name);
      target =
          matcher.replaceAll(
              m -> {
                String var = m.group(1);
                if (!args.hasNonNull(var))
                  throw new IllegalArgumentException("Missing URI variable: " + var);
                return Matcher.quoteReplacement(
                    URLEncoder.encode(args.get(var).asText(), StandardCharsets.UTF_8)
                        .replace("+", "%20"));
              });
      if (target.contains("{"))
        throw new IllegalArgumentException("Unsupported URI template expression");
    }
    JsonNode result = gateway.invoke(server, kind, target, args);
    return Map.of(
        "result",
        JSON.convertValue(result, Map.class),
        "durationMs",
        (System.nanoTime() - start) / 1000000);
  }

  @PostMapping("/playground/sessions")
  Object create(HttpSession owner, @RequestBody Map<String, String> input) {
    playground();
    return Map.of("id", agent.create(owner.getId(), input.get("groupId")).id);
  }

  @GetMapping("/playground/sessions/{id}")
  Object session(HttpSession owner, @PathVariable String id) {
    playground();
    synchronized (agent) {
      var s = agent.session(owner.getId(), id);
      return Map.of(
          "id",
          id,
          "groupId",
          s.group,
          "runs",
          s.runs.stream()
              .map(
                  r -> Map.of("id", r.id, "message", r.message, "model", r.model, "state", r.state))
              .toList());
    }
  }

  @DeleteMapping("/playground/sessions/{id}")
  void delete(HttpSession owner, @PathVariable String id) {
    playground();
    agent.delete(owner.getId(), id);
  }

  @PostMapping("/playground/sessions/{id}/runs")
  Object start(HttpSession owner, @PathVariable String id, @RequestBody Map<String, String> body) {
    playground();
    synchronized (agent) {
      return Map.of(
          "id",
          agent.start(agent.session(owner.getId(), id), body.get("message"), body.get("modelId"))
              .id);
    }
  }

  @GetMapping("/playground/runs/{id}/{kind:raw|trace}")
  Object snapshot(HttpSession owner, @PathVariable String id, @PathVariable String kind) {
    playground();
    var run = agent.run(owner.getId(), id);
    synchronized (run) {
      return JSON.convertValue(
          JSON.valueToTree(kind.equals("raw") ? run.raw : run.events), List.class);
    }
  }

  @GetMapping(value = "/playground/runs/{id}/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
  SseEmitter events(
      HttpSession owner,
      @PathVariable String id,
      @RequestHeader(value = "Last-Event-ID", defaultValue = "0") int after) {
    playground();
    var run = agent.run(owner.getId(), id);
    var out = new SseEmitter(run.timeout.toMillis() + 10000);
    agent.workers.execute(
        () -> {
          try {
            int cursor = Math.max(0, after);
            while (true) {
              List<ObjectNode> pending;
              boolean done;
              synchronized (run) {
                if (cursor >= run.events.size() && !run.done()) run.wait(5000);
                pending =
                    List.copyOf(
                        run.events.subList(Math.min(cursor, run.events.size()), run.events.size()));
                done = run.done();
              }
              if (pending.isEmpty() && !done) out.send(SseEmitter.event().comment("keepalive"));
              for (var e : pending) {
                out.send(SseEmitter.event().id(e.get("seq").asText()).data(e.toString()));
                cursor++;
              }
              if (done) break;
            }
            out.complete();
          } catch (Exception ex) {
            out.completeWithError(ex);
          }
        });
    return out;
  }

  @PostMapping("/playground/runs/{id}/stop")
  void stop(HttpSession owner, @PathVariable String id) {
    playground();
    agent.run(owner.getId(), id).stop();
  }

  record Approval(String callId, boolean allow) {}

  @PostMapping("/playground/runs/{id}/approval")
  void approval(HttpSession owner, @PathVariable String id, @RequestBody Approval a) {
    playground();
    agent.run(owner.getId(), id).approve(a.callId(), a.allow());
  }

  @ExceptionHandler(org.springframework.http.converter.HttpMessageNotReadableException.class)
  ResponseEntity<?> unreadable(){return ResponseEntity.badRequest().body(Map.of("error","Invalid JSON request"));}
  @ExceptionHandler(NoSuchElementException.class)
  ResponseEntity<?> missing() {
    return ResponseEntity.notFound().build();
  }

  @ExceptionHandler(IllegalArgumentException.class)
  ResponseEntity<?> invalid(IllegalArgumentException e) {
    return ResponseEntity.badRequest()
        .body(Map.of("error", Objects.toString(e.getMessage(), "Invalid request")));
  }

  @ExceptionHandler(RuntimeException.class)
  ResponseEntity<?> upstream(RuntimeException e) {
    if (e instanceof ResponseStatusException r)
      return ResponseEntity.status(r.getStatusCode())
          .body(Map.of("error", Objects.toString(r.getReason(), r.getStatusCode().toString())));
    return ResponseEntity.status(502)
        .body(
            Map.of(
                "error",
                e.getClass().getSimpleName().contains("Transport")
                    ? "MCP transport error"
                    : "MCP request failed",
                "type",
                e.getClass().getSimpleName()));
  }
}
