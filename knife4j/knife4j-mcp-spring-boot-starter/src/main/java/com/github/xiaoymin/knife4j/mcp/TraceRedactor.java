package com.github.xiaoymin.knife4j.mcp;

import static com.github.xiaoymin.knife4j.mcp.McpGateway.JSON;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.*;
import java.util.*;

final class TraceRedactor {
  private final List<String> secrets = new ArrayList<>();
  private final Set<String> fields = new HashSet<>();

  TraceRedactor(McpSettings settings) {
    settings.mcp().sensitiveFields().forEach(key -> fields.add(key.toLowerCase(Locale.ROOT)));
    addSecret(settings.basic().password());
    settings.mcp().models().forEach(m -> addSecret(m.apiKey()));
    settings
        .mcp()
        .groups()
        .forEach(
            g ->
                g.servers()
                    .forEach(
                        s -> {
                          if (s.headers() != null) s.headers().values().forEach(this::addSecret);
                        }));
  }

  private void addSecret(String s) {
    if (s != null && !s.isBlank()) {
      secrets.add(s);
      if (s.startsWith("Bearer ")) secrets.add(s.substring(7));
    }
  }

  JsonNode redact(JsonNode node) {
    if (node.isObject()) {
      ObjectNode result = JSON.createObjectNode();
      node.fields()
          .forEachRemaining(
              e -> {
                if (fields.contains(e.getKey().toLowerCase(Locale.ROOT))
                    || e.getKey()
                        .matches(
                            "(?i)authorization|cookie|set-cookie|password|api[-_]?key|access[-_]?token|secret"))
                  result.put(e.getKey(), "[redacted]");
                else result.set(e.getKey(), redact(e.getValue()));
              });
      return result;
    }
    if (node.isArray()) {
      ArrayNode result = JSON.createArrayNode();
      node.forEach(n -> result.add(redact(n)));
      return result;
    }
    if (node.isTextual()) {
      String original = node.asText(), text = original;
      for (String secret : secrets) text = text.replace(secret, "[redacted]");
      if (text.stripLeading().startsWith("{") || text.stripLeading().startsWith("["))
        try {
          JsonNode inner = JSON.readTree(text), safe = redact(inner);
          if (!inner.equals(safe)) text = safe.toString();
        } catch (com.fasterxml.jackson.core.JsonProcessingException ignored) {
        }
      return TextNode.valueOf(text);
    }
    return node;
  }
}
