package com.github.xiaoymin.knife4j.mcp;

import static com.github.xiaoymin.knife4j.mcp.McpGateway.JSON;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.*;
import java.io.*;
import java.net.URI;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.*;

/**
 * Raw entries use the serialized HTTP payload and received SSE data, not reconstructed messages.
 */
final class ModelClient {
  // Bound reads even if the provider never terminates an SSE line.
  private static final class LimitedInput extends FilterInputStream {
    int remaining = 512 * 1024;

    LimitedInput(InputStream stream) {
      super(stream);
    }

    @Override
    public int read(byte[] buf, int off, int len) throws IOException {
      int count = super.read(buf, off, Math.min(remaining + 1, len));
      if (count > 0 && (remaining -= count) < 0) throw new IOException("Model response limit");
      return count;
    }
  }

  private final HttpClient http =
      HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();

  ObjectNode complete(
      McpSettings.Model model, ArrayNode messages, ArrayNode tools, Playground.Run run)
      throws Exception {
    ObjectNode request = JSON.createObjectNode().put("model", model.model()).put("stream", true);
    request.set("messages", messages);
    if (!tools.isEmpty()) {
      request.set("tools", tools);
      request.put("tool_choice", "auto");
    }
    String payload = JSON.writeValueAsString(request);
    if (payload.getBytes(StandardCharsets.UTF_8).length > 512 * 1024)
      throw new IllegalArgumentException(
          "Model request too large; narrow the group or start a new conversation");
    URI uri = URI.create(model.baseUrl().toString().replaceAll("/+$", "") + "/chat/completions");
    var builder =
        HttpRequest.newBuilder(uri)
            .timeout(run.timeout)
            .header("Accept", "text/event-stream, application/json")
            .header("Content-Type", "application/json")
            .POST(HttpRequest.BodyPublishers.ofString(payload));
    if (model.apiKey() != null && !model.apiKey().isBlank())
      builder.header("Authorization", "Bearer " + model.apiKey());
    var raw = run.exchange(uri, JSON.readTree(payload));
    var response = http.send(builder.build(), HttpResponse.BodyHandlers.ofInputStream());
    String type = response.headers().firstValue("Content-Type").orElse("");
    synchronized (run) {
      raw.put("httpStatus", response.statusCode()).put("contentType", type);
    }
    try (var stream = response.body()) {
      run.attach(stream);
      if (response.statusCode() / 100 != 2)
        throw new IOException("Model HTTP " + response.statusCode());
      if (type.startsWith("application/json")) {
        byte[] bytes = stream.readNBytes(512 * 1024 + 1);
        if (bytes.length > 512 * 1024) throw new IOException("Model response limit");
        var body = JSON.readTree(bytes);
        synchronized (run) {
          run.reserve(body);
          raw.set("response", run.redactor.redact(body));
        }
        var choice = body.path("choices").path(0);
        return finish(
            choice.path("message"),
            choice.path("finish_reason").asText(),
            body.get("usage"),
            run,
            raw);
      }
      if (!type.startsWith("text/event-stream"))
        throw new IOException("Unsupported model content type");
      var answer = JSON.createObjectNode().put("role", "assistant");
      var text = new StringBuilder();
      var calls = new TreeMap<Integer, ObjectNode>();
      var reader =
          new BufferedReader(
              new InputStreamReader(new LimitedInput(stream), StandardCharsets.UTF_8));
      var frame = new StringBuilder();
      String reason = null;
      JsonNode usage = null;
      int size = 0;
      while (true) {
        String line = reader.readLine();
        if (line != null && (size += line.length() + 1) > 512 * 1024)
          throw new IOException("Model stream limit");
        if (line != null && !line.isEmpty()) {
          if (line.startsWith("data:"))
            frame.append(line.substring(5).replaceFirst("^ ", "")).append('\n');
          continue;
        }
        String data = frame.toString().stripTrailing();
        frame.setLength(0);
        if (!data.isEmpty()) {
          synchronized (run) {
            run.reserve(TextNode.valueOf(data));
            raw.withArray("sseData").add(run.redactor.redact(TextNode.valueOf(data)));
          }
          if (data.equals("[DONE]")) break;
          JsonNode chunk = JSON.readTree(data);
          if (chunk.hasNonNull("usage")) usage = chunk.get("usage");
          for (var choice : chunk.path("choices")) {
            if (choice.path("index").asInt() != 0) continue;
            if (choice.hasNonNull("finish_reason")) reason = choice.get("finish_reason").asText();
            JsonNode delta = choice.path("delta");
            if (delta.hasNonNull("content")) {
              String value = delta.get("content").asText();
              text.append(value);
              run.event("message.delta", Map.of("text", value));
            }
            for (var part : delta.path("tool_calls")) {
              var call =
                  calls.computeIfAbsent(
                      part.path("index").asInt(),
                      i -> JSON.createObjectNode().put("type", "function"));
              append(call, "id", part);
              var function = call.withObject("/function");
              append(function, "name", part.path("function"));
              append(function, "arguments", part.path("function"));
            }
          }
        }
        if (line == null) break;
      }
      answer.put("content", text.toString());
      if (!calls.isEmpty()) calls.values().forEach(answer.withArray("tool_calls")::add);
      return finish(answer, reason, usage, run, raw);
    } finally {
      run.detach();
    }
  }

  private static void append(ObjectNode target, String key, JsonNode source) {
    if (source.hasNonNull(key))
      target.put(key, target.path(key).asText("") + source.get(key).asText());
  }

  private ObjectNode finish(
      JsonNode message, String reason, JsonNode usage, Playground.Run run, ObjectNode raw)
      throws IOException {
    if (!(message instanceof ObjectNode object)
        || !message.path("role").asText().equals("assistant")
        || !Set.of("stop", "tool_calls").contains(Objects.toString(reason, ""))
        || ("tool_calls".equals(reason) != !message.path("tool_calls").isEmpty()))
      throw new IOException("Incomplete model response");
    synchronized (run) {
      run.reserve(message);
      raw.set("derivedMessage", run.redactor.redact(message));
      if (usage != null) raw.set("usage", usage);
    }
    run.event("model.finished", usage == null ? Map.of() : Map.of("usage", usage));
    return object;
  }
}
