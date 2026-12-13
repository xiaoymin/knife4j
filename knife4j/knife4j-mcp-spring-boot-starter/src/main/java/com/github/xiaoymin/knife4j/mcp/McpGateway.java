package com.github.xiaoymin.knife4j.mcp;

import static com.github.xiaoymin.knife4j.mcp.McpSettings.*;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import io.modelcontextprotocol.client.McpClient;
import io.modelcontextprotocol.client.transport.HttpClientStreamableHttpTransport;
import io.modelcontextprotocol.json.schema.JsonSchemaValidatorSupplier;
import io.modelcontextprotocol.modern.client.transport.*;
import io.modelcontextprotocol.spec.McpSchema.*;
import java.net.http.*;
import java.time.Duration;
import java.util.*;
import java.util.function.Function;

final class McpGateway {
  static final ObjectMapper JSON = new ObjectMapper().findAndRegisterModules();
  static final Duration TIMEOUT = Duration.ofSeconds(15);
  final McpSettings settings;

  McpGateway(McpSettings settings) {
    this.settings = settings;
    var ids = new HashSet<String>();
    for (var group : settings.mcp().groups()) {
      checkId(ids, group.id());
      var servers = new HashSet<String>();
      for (var server : group.servers()) {
        checkId(servers, server.id());
        validateUri(server.endpoint());
        if (!"streamable-http".equals(server.transport())
            || !Set.of("2025-11-25", "2025-06-18", "2025-03-26", "2026-07-28")
                .contains(server.protocolVersion()))
          throw new IllegalArgumentException("Unsupported MCP protocol or transport");
      }
    }
    ids.clear();
    for (var model : settings.mcp().models()) {
      checkId(ids, model.id());
      validateUri(model.baseUrl());
    }
  }

  static void checkId(Set<String> ids, String id) {
    if (id == null || !id.matches("[a-zA-Z0-9_-]{1,64}") || !ids.add(id))
      throw new IllegalArgumentException("Invalid or duplicate id");
  }

  Group group(String id) {
    return settings.mcp().groups().stream()
        .filter(g -> g.id().equals(id))
        .findFirst()
        .orElseThrow();
  }

  Server server(String group, String id) {
    return group(group).servers().stream().filter(s -> s.id().equals(id)).findFirst().orElseThrow();
  }

  record Listing(String serverId, String status, List<JsonNode> items, String source) {
    Listing(String serverId, String status, List<JsonNode> items) {
      this(serverId, status, items, "network_request");
    }
  }

  record CacheKey(String group, String kind, String server) {}

  record Cached(long expires, Listing listing) {}

  final Map<CacheKey, Cached> cache = new java.util.concurrent.ConcurrentHashMap<>();

  void refresh(String group) {
    group(group);
    cache.keySet().removeIf(key -> key.group().equals(group));
  }

  List<Listing> list(String group, String kind) {
    return group(group).servers().stream()
        .map(
            server -> {
              try {
                var key = new CacheKey(group, kind, server.id());
                var cached = cache.get(key);
                if (cached != null && cached.expires() > System.nanoTime()) {
                  var old = cached.listing();
                  return new Listing(server.id(), old.status(), old.items(), "cache_hit");
                }
                var listing =
                    withClient(
                        server,
                        client -> {
                          if (!kind.equals("capabilities")
                              && !client
                                  .capabilities()
                                  .hasNonNull(kind.equals("templates") ? "resources" : kind))
                            return new Listing(server.id(), "unsupported", List.of());
                          if (kind.equals("capabilities"))
                            return new Listing(server.id(), "ok", List.of(client.capabilities()));
                          var items = new ArrayList<JsonNode>();
                          var seen = new HashSet<String>();
                          String cursor = null;
                          do {
                            JsonNode page = JSON.valueToTree(client.page(kind, cursor));
                            page.path(kind.equals("templates") ? "resourceTemplates" : kind)
                                .forEach(items::add);
                            cursor = page.path("nextCursor").asText(null);
                            if (seen.size() >= 100
                                || items.size() > 5000
                                || (cursor != null && !seen.add(cursor)))
                              throw new IllegalStateException("Listing limit");
                          } while (cursor != null && !cursor.isBlank());
                          return new Listing(server.id(), "ok", items);
                        });
                if (!server.protocolVersion().equals("2026-07-28")) {
                  cache.put(
                      key, new Cached(System.nanoTime() + Duration.ofSeconds(20).toNanos(), listing));
                }
                return listing;
              } catch (RuntimeException ex) {
                return new Listing(server.id(), "discovery_error", List.of());
              }
            })
        .toList();
  }

  interface Connection {
    JsonNode capabilities();

    Object page(String kind, String cursor);

    Object invoke(String kind, String name, Map<String, Object> arguments);
  }

  private <T> T withClient(Server s, Function<Connection, T> action) {
    var headers = s.headers() == null ? Map.<String, String>of() : s.headers();
    if (s.protocolVersion().equals("2026-07-28")) {
      var transport =
          HttpClientMcpTransport.builder(s.endpoint())
              .connectTimeout(TIMEOUT)
              .maxResponseSize(2 << 20)
              .requestCustomizer(
                  McpHttpRequestCustomizer.fromSync((req, h, ctx) -> headers.forEach(h::set)))
              .build();
      var sdk =
          io.modelcontextprotocol.modern.client.McpClient.sync(transport)
              .roundTimeout(TIMEOUT)
              .callTimeout(TIMEOUT)
              .build();
      return action.apply(
          new Connection() {
            public JsonNode capabilities() {
              return JSON.valueToTree(sdk.discover().capabilities());
            }

            public Object page(String kind, String c) {
              return switch (kind) {
                case "tools" -> sdk.tools().cursor(c).list();
                case "resources" -> sdk.resources().cursor(c).list();
                case "templates" -> sdk.resourceTemplates().cursor(c).list();
                case "prompts" -> sdk.prompts().cursor(c).list();
                default -> throw new IllegalArgumentException();
              };
            }

            public Object invoke(String kind, String name, Map<String, Object> args) {
              return switch (kind) {
                case "tools" -> sdk.tool(name).arguments(args).call();
                case "prompts" -> {
                  var strings = new LinkedHashMap<String, String>();
                  args.forEach((k, v) -> strings.put(k, (String) v));
                  yield sdk.prompt(name).arguments(strings).get();
                }
                case "resources" -> sdk.resource(name).read();
                default -> throw new IllegalArgumentException();
              };
            }
          });
    }
    var request = HttpRequest.newBuilder();
    headers.forEach(request::header);
    var uri = s.endpoint();
    var transport =
        HttpClientStreamableHttpTransport.builder(uri.getScheme() + "://" + uri.getRawAuthority())
            .endpoint(uri.getRawPath())
            .requestBuilder(request)
            .openConnectionOnStartup(false)
            .connectTimeout(TIMEOUT)
            .supportedProtocolVersions(List.of(s.protocolVersion()))
            .maxResponseSize(2 << 20)
            .build();
    try (var sdk =
        McpClient.sync(transport).requestTimeout(TIMEOUT).initializationTimeout(TIMEOUT).build()) {
      var init = sdk.initialize();
      return action.apply(
          new Connection() {
            public JsonNode capabilities() {
              return JSON.valueToTree(init.capabilities());
            }

            public Object page(String kind, String c) {
              return switch (kind) {
                case "tools" -> sdk.listTools(c);
                case "resources" -> sdk.listResources(c);
                case "templates" -> sdk.listResourceTemplates(c);
                case "prompts" -> sdk.listPrompts(c);
                default -> throw new IllegalArgumentException();
              };
            }

            public Object invoke(String kind, String name, Map<String, Object> args) {
              return switch (kind) {
                case "tools" -> sdk.callTool(new CallToolRequest(name, args));
                case "resources" -> sdk.readResource(new ReadResourceRequest(name));
                case "prompts" -> sdk.getPrompt(new GetPromptRequest(name, args));
                default -> throw new IllegalArgumentException();
              };
            }
          });
    }
  }

  JsonNode invoke(Server server, String kind, String name, ObjectNode args) {
    Map<String, Object> values =
        JSON.convertValue(args, new com.fasterxml.jackson.core.type.TypeReference<>() {});
    return withClient(server, c -> JSON.valueToTree(c.invoke(kind, name, values)));
  }

  static void localSchema(JsonNode n) {
    if (n.isObject())
      n.fields()
          .forEachRemaining(
              e -> {
                if (Set.of("$schema", "$ref", "$dynamicRef", "$recursiveRef", "$id")
                        .contains(e.getKey())
                    && !e.getValue().asText().startsWith("#")
                    && !e.getKey().equals("$schema"))
                  throw new IllegalArgumentException("External schema references are unsupported");
                localSchema(e.getValue());
              });
    if (n.isArray()) n.forEach(McpGateway::localSchema);
  }

  static void validate(JsonNode tool, ObjectNode args) {
    JsonNode schema = tool.path("inputSchema").deepCopy();
    localSchema(schema);
    if (schema instanceof ObjectNode object) object.remove("$schema");
    var validator =
        ServiceLoader.load(JsonSchemaValidatorSupplier.class).findFirst().orElseThrow().get();
    var result =
        validator.validate(
            JSON.convertValue(
                schema,
                new com.fasterxml.jackson.core.type.TypeReference<Map<String, Object>>() {}),
            JSON.convertValue(args, Map.class));
    if (!result.valid()) throw new IllegalArgumentException(result.errorMessage());
  }
}
