---
title: 5.0.0 组件接入指南
slug: /quick-start/knife4j-5
---

**5.0.0 是当前推荐的稳定版。** 在已有应用中，先确认 Java 与 Spring Boot 的版本，再按应用所用的 Web 框架或要添加的功能选择组件。首次使用可先完成 [快速开始](./index.mdx)。

## 选择组件和运行环境

| 使用场景 | 最低 Java | Spring Boot 基线 | 组件 |
| --- | --- | --- | --- |
| Spring MVC | 17 | 3.5.x | `knife4j-openapi3-jakarta-spring-boot-starter` |
| Spring WebFlux | 17 | 3.5.x | `knife4j-openapi3-webflux-jakarta-spring-boot-starter` |
| Spring MVC | 17 | 4.0 起，覆盖 4.0～4.2 系列 | `knife4j-openapi3-boot4-spring-boot-starter` |
| Spring WebFlux | 17 | 4.0 起，覆盖 4.0～4.2 系列 | `knife4j-openapi3-webflux-boot4-spring-boot-starter` |
| 聚合下游文档 | 17 | 3.5.x 或受支持的 4.x，配套 Spring Cloud | `knife4j-gateway-spring-boot-starter` |
| MCP 工具与 Playground | 21 | 3.5.x Servlet；本版构建基线为 3.5.16 | `knife4j-mcp-spring-boot-starter` |
| 只嵌入静态页面 | 由宿主决定 | 资源包自身没有 Boot 依赖 | `knife4j-openapi3-ui` |

Java 17 是 OpenAPI 集成的运行下限；同一应用再引入 MCP 时，整体运行下限为 Java 21。表中 Boot 版本指 Knife4j 5.0.0 的适配系列，建议使用所选系列的维护补丁。业务应用沿用自己的 Spring Boot BOM；从源码构建整个 Knife4j 项目需要 JDK 21 和 Node.js 22.13+，使用已发布 starter 无需 Node.js。[Spring Boot 3.5 系统要求](https://docs.spring.io/spring-boot/3.5/system-requirements.html) · [Spring Boot 4.0 系统要求](https://docs.spring.io/spring-boot/4.0/system-requirements.html)

## 接入 OpenAPI 文档

下面四种依赖任选其一，随后使用本节共用的分组配置和验证步骤。已有 starter 的项目会自动获得 UI 资源。

### Boot 3.5 · Spring MVC

已有 Servlet MVC 应用使用此坐标，引入 springdoc 2.10.2。

```xml
<dependency>
  <groupId>com.github.xiaoymin</groupId>
  <artifactId>knife4j-openapi3-jakarta-spring-boot-starter</artifactId>
  <version>5.0.0</version>
</dependency>
```

### Boot 3.5 · Spring WebFlux

已有响应式 WebFlux 应用使用此坐标，引入 springdoc 2.10.2。

```xml
<dependency>
  <groupId>com.github.xiaoymin</groupId>
  <artifactId>knife4j-openapi3-webflux-jakarta-spring-boot-starter</artifactId>
  <version>5.0.0</version>
</dependency>
```

### Boot 4 · Spring MVC

Boot 4 的 Servlet MVC 应用使用此坐标，引入 springdoc 3.3.0。

```xml
<dependency>
  <groupId>com.github.xiaoymin</groupId>
  <artifactId>knife4j-openapi3-boot4-spring-boot-starter</artifactId>
  <version>5.0.0</version>
</dependency>
```

### Boot 4 · Spring WebFlux

Boot 4 的响应式 WebFlux 应用使用此坐标，引入 springdoc 3.3.0。

```xml
<dependency>
  <groupId>com.github.xiaoymin</groupId>
  <artifactId>knife4j-openapi3-webflux-boot4-spring-boot-starter</artifactId>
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

已有 Spring Cloud Gateway Server WebFlux 的网关应用添加以下依赖。宿主项目需要已引入 `spring-cloud-starter-gateway-server-webflux` 并用匹配的 Spring Cloud BOM 管理其版本。

```xml
<dependency>
  <groupId>com.github.xiaoymin</groupId>
  <artifactId>knife4j-gateway-spring-boot-starter</artifactId>
  <version>5.0.0</version>
</dependency>
```

假设已有路由将 `/orders/**` 去掉第一段前缀后转发给订单服务，可配置一个手工分组。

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

在 Java 21+、Spring Boot 3.5.x 的 Servlet 应用中添加以下依赖。

```xml
<dependency>
  <groupId>com.github.xiaoymin</groupId>
  <artifactId>knife4j-mcp-spring-boot-starter</artifactId>
  <version>5.0.0</version>
</dependency>
```

单独调试 MCP 工具只需要一个可用的 MCP 服务。需要同时展示 OpenAPI 文档时，再添加上表对应的 OpenAPI starter。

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

## 只嵌入 OpenAPI 静态页面

已有文档生成服务，只需要把 UI 嵌入现有 Java Web 应用时，可以单独使用资源包。

```xml
<dependency>
  <groupId>com.github.xiaoymin</groupId>
  <artifactId>knife4j-openapi3-ui</artifactId>
  <version>5.0.0</version>
</dependency>
```

宿主需要提供 JAR 中 `META-INF/resources` 下的静态文件，并已有可供浏览器访问的 OpenAPI 3 定义。默认访问 `/doc.html`；页面从 `./v3/api-docs/swagger-config` 发现分组，也支持默认定义地址 `./v3/api-docs`。独立资源包无需 Knife4j YAML 配置，也不会扫描 Controller。

例如，把以下内容作为 `docs-config.json` 与 `doc.html` 同路径提供，再访问 `/doc.html?configUrl=./docs-config.json`。将定义地址替换为实际服务路径，选择“订单”后应看到该服务的接口目录。

```json
{ "urls": [{ "name": "订单", "url": "./openapi/orders.json" }] }
```

## 从旧版本升级

1. 确认项目使用的 Spring Boot 版本、MVC 或 WebFlux 栈，以及服务返回的规范。5.0 使用 OpenAPI 3，仍依赖 Swagger 2 或 Springfox 的项目请沿用 [4.x 接入文档](./knife4j-4.mdx)。
2. 移除旧的 Knife4j starter，按上表选择新坐标。早期 5.0 快照中的 `boot35` starter 对应 Jakarta 坐标，`boot40`、`boot41`、`boot42` 对应统一的 Boot 4 坐标。将依赖版本改为 `5.0.0`，检查依赖树中的 springdoc 主版本。
3. 启动应用，核对分组列表，打开具体接口再试发一次请求。经过网关部署时，再核对发送地址中的服务前缀。改版范围见 [5.0.0 更新日志](../changelog/5.x/5.0.md)。
