---
title: Knife4j 5.0 接入指南
slug: /quick-start/knife4j-5
---

## 接入 OpenAPI 文档

在业务应用中，按 Spring Boot 版本和 Web 框架选择一个 starter。表中各模块的 groupId 均为 `com.github.xiaoymin`，版本均为 `5.0.0`。业务项目继续使用自己的 Spring Boot BOM。页面资源已打包到 JAR 中，部署应用时无需安装 Node.js。

| Spring Boot | Spring MVC | Spring WebFlux | springdoc |
| --- | --- | --- | --- |
| 3.5.x | `knife4j-openapi3-jakarta-spring-boot-starter` | `knife4j-openapi3-webflux-jakarta-spring-boot-starter` | 2.10.2 |
| 4.0.x、4.1.x、4.2.x | `knife4j-openapi3-boot4-spring-boot-starter` | `knife4j-openapi3-webflux-boot4-spring-boot-starter` | 3.3.0 |

例如，Spring Boot 3.5 MVC 项目在 `pom.xml` 中添加以下依赖。其他组合只需替换 artifactId。

```xml
<dependency>
  <groupId>com.github.xiaoymin</groupId>
  <artifactId>knife4j-openapi3-jakarta-spring-boot-starter</artifactId>
  <version>5.0.0</version>
</dependency>
```

启动已有 Controller 的应用后，打开 `/doc.html`。若应用部署在 `/orders` 上下文，入口是 `/orders/doc.html`。可先访问同一上下文的 `/v3/api-docs` 验证 springdoc 已生成 JSON 定义。

### 配置分组

默认文档可以直接使用。需要按接口路径分组时，在 `application.yml` 配置 springdoc，例如为订单接口创建一个分组。

```yaml
springdoc:
  group-configs:
    - group: orders
      paths-to-match:
        - /api/orders/**
```

打开 `/v3/api-docs/swagger-config` 可以核对分组列表，再打开 `/v3/api-docs/orders` 检查该组的接口。使用自定义发现地址时，可通过 `doc.html?configUrl=./my-config` 指定。应用启用 Spring Security 时，应按项目的访问策略配置 `/doc.html`、`/webjars/knife4j/**` 和文档定义地址的权限。

### 调试与导出

打开接口，切换到“在线调试”，填写参数后核对顶部的请求地址，再发送请求。多个接口需要相同的 Header 或 Query 参数时，在“设置 → 全局参数”中配置一次即可。参数保存在当前浏览器中，分享接口链接时，对方使用自己的调试配置。

接口详情右上角可复制当前接口的文档链接或 Markdown。需要交付整组文档时，在“设置 → 导出文档”中选择 Markdown、Word 或离线 HTML；需要交给代码生成器时选择 OpenAPI JSON。

## 在网关上聚合下游服务

已有 Spring Cloud Gateway Server WebFlux 的项目引入 `com.github.xiaoymin:knife4j-gateway-spring-boot-starter:5.0.0`。假设已有路由将 `/orders/**` 去掉第一段前缀后转发给订单服务，可配置一个手工分组。

```yaml
knife4j:
  gateway:
    enabled: true
    strategy: manual
    routes:
      - name: 订单
        url: /orders/v3/api-docs
        context-path: /orders
```

访问网关的 `/doc.html`。其中 `url` 指向下游文档，`context-path` 是在线调试使用的业务前缀。如果多个服务已按路径前缀配置路由，可改用 `strategy: discover` 从路由发现分组。网关页面的 Basic 认证由 `knife4j.gateway.basic` 配置。

## 接入 MCP 服务

在 Java 21 或更高版本的 Spring MVC 应用中添加 `com.github.xiaoymin:knife4j-mcp-spring-boot-starter:5.0.0`。单独调试 MCP 工具只需要一个可用的 MCP 服务。需要同时展示 OpenAPI 文档时，再添加上表对应的 OpenAPI starter。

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
```

为宿主进程设置登录用户名、密码，以及上游服务的 MCP 地址。协议版本按上游实际支持的版本填写，远程服务使用 HTTPS。上游需要令牌时，在对应的 server 下配置 `headers.Authorization`。重启后打开 `/doc-mcp.html`，通过 Basic 认证，选择服务并打开一个 Tool。在“在线调试”中填入参数，点击执行并按提示确认，即可查看结果。将 `debug-enabled` 设为 `false` 可仅开放文档发现与阅读。

需要由模型调用工具时，将以下配置合并到上述 `knife4j.mcp` 节点，并设置支持工具调用的模型、API 根地址（例如 `https://model.example/v1`）及密钥。

```yaml
playground:
  enable: true
  default-model: team
models:
  - id: team
    name: 团队模型
    model: ${MODEL_NAME}
    base-url: ${MODEL_BASE_URL}
    api-key: ${MODEL_API_KEY}
```

打开 Playground 即可从对话进入 Trace 和 Raw 视图。`knife4j.basic`、`knife4j.production` 属于 MCP Servlet starter；仅引入 OpenAPI starter 时，请通过应用现有的安全配置管理文档访问。

## 从旧版本升级

1. 确认项目使用的 Spring Boot 版本、MVC 或 WebFlux 栈，以及服务返回的规范。5.0 使用 OpenAPI 3，仍依赖 Swagger 2 或 Springfox 的项目请沿用 [4.x 接入文档](./index.mdx)。
2. 移除旧的 Knife4j starter，按上表选择新坐标。早期 5.0 快照中的 `boot35` starter 对应 Jakarta 坐标，`boot40`、`boot41`、`boot42` 对应统一的 Boot 4 坐标。将依赖版本改为 `5.0.0`，检查依赖树中的 springdoc 主版本。
3. 启动应用，核对分组列表，打开具体接口再试发一次请求。经过网关部署时，再核对发送地址中的服务前缀。改版范围见 [5.0.0 更新日志](../changelog/5.x/5.0.md)。
