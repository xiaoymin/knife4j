package com.github.xiaoymin.knife4j.mcp;

import java.net.URI;
import java.time.Duration;
import java.util.*;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.NestedConfigurationProperty;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * @param enable 是否允许访问 Knife4j 文档。
 * @param production 是否在生产模式下关闭文档和 MCP 入口。
 */
@ConfigurationProperties("knife4j")
record McpSettings(
    @DefaultValue("true") boolean enable,
    boolean production,
    @DefaultValue Basic basic,
    @DefaultValue Mcp mcp) {
  /**
   * @param enable 是否为文档和 MCP 入口启用 HTTP Basic 认证。
   * @param username HTTP Basic 用户名。
   * @param password HTTP Basic 密码。
   */
  record Basic(boolean enable, String username, String password) {}

  /**
   * @param enable 是否启用 MCP 服务目录。
   * @param debugEnabled 是否允许在线调试 MCP 服务。
   * @param groups MCP 服务分组。
   * @param models Playground 可选的模型。
   * @param sensitiveFields 调试记录中需要额外脱敏的字段名。
   */
  record Mcp(
      boolean enable,
      boolean debugEnabled,
      @DefaultValue List<Group> groups,
      @DefaultValue List<Model> models,
      @DefaultValue List<String> sensitiveFields,
      @DefaultValue @NestedConfigurationProperty Playground playground) {}

  /**
   * @param enable 是否启用 MCP Playground。
   * @param defaultModel 默认模型的配置 ID。
   * @param maxSteps 单次运行允许的最大步数。
   * @param maxToolCalls 单次运行允许的最大工具调用次数。
   * @param runTimeout 单次运行的超时时间。
   * @param sessionTtl 会话保留时间。
   * @param maxConcurrentRuns 同时运行的任务数上限。
   */
  record Playground(
      boolean enable,
      String defaultModel,
      @DefaultValue("10") int maxSteps,
      @DefaultValue("30") int maxToolCalls,
      @DefaultValue("120s") Duration runTimeout,
      @DefaultValue("30m") Duration sessionTtl,
      @DefaultValue("4") int maxConcurrentRuns) {}

  record Group(String id, String name, List<Server> servers) {}

  record Server(
      String id,
      URI endpoint,
      @DefaultValue("streamable-http") String transport,
      @DefaultValue("2025-11-25") String protocolVersion,
      Map<String, String> headers,
      @DefaultValue List<String> autoApproveTools) {}

  record Model(String id, String name, String model, URI baseUrl, String apiKey) {}

  boolean available() {
    return enable && !production && mcp.enable;
  }

  boolean playgroundEnabled() {
    return available() && mcp.debugEnabled && mcp.playground.enable;
  }

  static void validateUri(URI uri) {
    if (uri == null
        || uri.getHost() == null
        || uri.getUserInfo() != null
        || uri.getFragment() != null
        || uri.getQuery() != null
        || !("https".equals(uri.getScheme())
            || ("http".equals(uri.getScheme())
                && Set.of("localhost", "127.0.0.1", "[::1]").contains(uri.getHost()))))
      throw new IllegalArgumentException("Use HTTPS or a loopback HTTP endpoint");
  }
}
