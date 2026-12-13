# Knife4j MCP Starter

依赖坐标为 `com.github.xiaoymin:knife4j-mcp-spring-boot-starter:5.0.0`。在 Servlet / Spring MVC 应用中使用 Java 21，配置位于宿主的 application.yml。MCP 模块独立于 springdoc，已有 OpenAPI Starter 可以按需同时引入。

```yaml
knife4j:
  enable: true
  production: false
  basic:
    enable: true
    username: ${KNIFE4J_USERNAME}
    password: ${KNIFE4J_PASSWORD}
  mcp:
    enable: true
    debug-enabled: true
    groups:
      - id: library
        name: 团队知识库
        servers:
          - id: documents
            endpoint: ${MCP_ENDPOINT}
            transport: streamable-http
            protocol-version: '2025-11-25'
            headers:
              Authorization: 'Bearer ${MCP_TOKEN}'
            auto-approve-tools: [search_documents]
    playground:
      enable: true
      default-model: team
      max-steps: 10
      max-tool-calls: 30
      run-timeout: 120s
      session-ttl: 30m
      max-concurrent-runs: 4
    models:
      - id: team
        name: 团队模型
        model: ${MODEL_NAME}
        base-url: ${MODEL_BASE_URL}
        api-key: ${MODEL_API_KEY}
```

打开 `/doc-mcp.html` 后，通过左上角选择服务分组。Tools、Prompts、Resources 使用官方 MCP Java SDK 发现，点击条目可查看原生定义并单独调用。选择 `2026-07-28` 使用 Modern Client，`2025-11-25` 使用 Legacy Client。单项调试可独立于模型使用。资源模板支持简单的 `{变量}` 展开。

Playground 的模型地址配置到兼容服务的 API 根路径（如 `https://model.example/v1`），模型需支持 Chat Completions 工具调用。Chat 展示对话和工具执行，Trace 展示本轮事件，Raw 展示各次模型 HTTP 请求体、响应和聚合结果。模型配置和工具凭据在服务端使用。每个工具执行前会校验参数；只有服务端明确配置在 `auto-approve-tools` 中的工具可跳过确认。按分组汇总工具，遇到同名工具会在模型侧生成别名。会话、事件和 Raw 临时保存在当前实例内存中。

默认关闭 MCP。开启时须配置 Basic Auth，两个文档入口共用同一 realm。`production: true` 关闭文档访问，`debug-enabled: false` 保留发现与文档阅读，`playground.enable: false` 可单独关闭模型调试。远程上游地址使用 HTTPS，本地回环地址可以使用 HTTP。

## 本地预览

从仓库根目录运行：

```sh
mvn -f knife4j/pom.xml -pl knife4j-mcp-spring-boot-starter -am clean install
cd knife4j/knife4j-mcp-spring-boot-starter
./preview/start.sh
```

打开 http://localhost:3108/doc-mcp.html ，用户名为 `preview`，密码由脚本打印。浏览器通过原生 Basic Auth 登录。模拟 MCP 服务和模拟模型监听本机 3110 端口，3108 是实际的 Java Starter。Ctrl+C 结束这两个预览进程。两个分组分别用于验证 Modern 和 Legacy 协议。发送“列出当前知识库中的文档”可查看两次模型请求及中间的工具结果，发送“生成草稿”可测试执行确认。

OpenAPI 开发服务可继续在 3107 读取配置的 OpenAPI 分组。设置 `KNIFE4J_DISABLE_OPENAPI_MOCK=true` 后，旧的本地模拟业务接口返回 404；设置 `KNIFE4J_MCP_PREVIEW_URL=http://localhost:3108/doc-mcp.html` 可从 3107 的同名地址直接进入 Java 预览。

要复查协议和模型交互，在另一个终端设置相同的 `KNIFE4J_PREVIEW_PASSWORD`，然后运行 `node preview/verify.mjs`。脚本检查两个协议分组、分页、Basic challenge、工具确认、多轮模型请求及跨会话隔离。可用 `knife4j.mcp.sensitive-fields` 额外声明 Trace、Raw 中需要过滤的 JSON 字段名。
