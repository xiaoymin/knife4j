# Knife4j React 接入

本分支的 Maven 版本为 `5.0.0`。构建机安装 Node.js 22.13+、npm、JDK 21+ 和 Maven（只构建 OpenAPI 模块可用 JDK 17），然后在仓库根目录运行：

```sh
mvn -f knife4j/pom.xml clean install
```

Maven 在 generate-resources 阶段安装锁定的前端依赖并执行 Next 静态导出。业务项目仅需引入对应 starter，运行时由 Spring Boot 提供静态资源。

| Spring Boot | MVC starter | WebFlux starter | springdoc-openapi |
|---|---|---|---|
| 3.5.x | knife4j-openapi3-jakarta-spring-boot-starter | knife4j-openapi3-webflux-jakarta-spring-boot-starter | 2.10.2 |
| 4.0.x、4.1.x、4.2.x | knife4j-openapi3-boot4-spring-boot-starter | knife4j-openapi3-webflux-boot4-spring-boot-starter | 3.3.0 |

从早期 5.0 快照迁移时，将原 `knife4j-webmvc-boot35-starter` 或 `knife4j-webflux-boot35-starter` 替换为表中相应的 Jakarta 坐标。原 `boot40`、`boot41`、`boot42` 均替换为同一列的 `boot4` 坐标。业务项目继续用自己的 Spring Boot BOM 管理框架版本。[springdoc 官方发布记录](https://github.com/springdoc/springdoc-openapi/releases)

例如，Spring Boot 3.5.x MVC 项目使用以下依赖：

```xml
<dependency>
  <groupId>com.github.xiaoymin</groupId>
  <artifactId>knife4j-openapi3-jakarta-spring-boot-starter</artifactId>
  <version>5.0.0</version>
</dependency>
```

访问应用上下文中的 `/doc.html`。界面从 `v3/api-docs/swagger-config` 发现分组，也可读取默认 `v3/api-docs`。通过 `doc.html?configUrl=...` 可指定自定义 springdoc 配置地址。使用 Spring Security 的应用需为文档配置、定义、页面和 WebJar 资源配置相应访问权限。

## 网关聚合

Spring Cloud Gateway Server WebFlux 项目统一引入 `com.github.xiaoymin:knife4j-gateway-spring-boot-starter:5.0.0`。网关负责聚合分组，各下游服务用 springdoc 生成 OpenAPI 3 文档。[网关接入与配置示例](knife4j-gateway-spring-boot-starter/README.md)

## 发布到 Maven Central

使用 JDK 21 构建整个 reactor。维护者可先运行 `mvn -f knife4j/pom.xml clean verify` 验证正式版本。准备发布时，在个人 Maven settings 的 `central` server 中配置有该命名空间权限的 Central Portal token，并准备好签名用的 GPG 私钥，然后执行：

```sh
mvn -f knife4j/pom.xml -Pcentral-release clean deploy
```

此 profile 附加源码和 Javadoc 并签名。上传通过校验后，维护者在 Portal 手动确认发布。[Sonatype Maven 发布说明](https://central.sonatype.org/publish/publish-portal-maven/)

## 发布到公司内网 Nexus

在内网构建机的 Maven `settings.xml` 中配置与 `ais-parent` 相同的 server ID。开发快照使用 `nexus-torchv-snapshots`，正式版本使用 `nexus-torchv-releases`。构建机需要对应仓库的写权限。

从仓库根目录执行以下命令，发布父 POM、前端 WebJar 和全部 starter：

```sh
mvn -f knife4j/pom.xml -Ptorchv-nexus clean deploy
```

如需先在本机验证发布流程，可将发布目标指定为临时目录：

```sh
staging_dir=$(mktemp -d)
mvn -f knife4j/pom.xml -Ptorchv-nexus clean deploy \
  "-DaltDeploymentRepository=local-stage::file://${staging_dir}"
```

内网业务项目沿用上面的依赖坐标，正式版从 releases 仓库解析。

## 前端开发

```sh
cd knife4j-react
npm ci
npm run dev
```

打开 http://localhost:3107/doc.html 。默认展示本地示例。在 `knife4j-react/.env.development.local` 设置 `KNIFE4J_PREVIEW_ORIGIN=https://api.example.com`，重启开发服务即可读取该服务的 springdoc 分组。访问 http://localhost:3107/doc.html?source=mock 可切换到本地示例 public/mock/openapi.json，提供 6 个分组、27 个接口。请求由同一个 Next 开发服务接收，返回样例数据并回显参数、请求体或上传文件信息（单次请求上限 8 MiB）。可在同一分组打开多个接口标签，对照文档和调试结果。单独运行 npm run build 可在 dist 中得到 doc.html 和 webjars 资源目录。mock 仅用于开发，不进入 WebJar。

界面支持按标签、路径、方法或摘要搜索接口，查看请求参数、模型字段及响应结构，下载 OpenAPI JSON、Markdown、独立 HTML 和 Word 文档。调试请求可配置当前分组共用的 Header 和 Query 参数，并查看实际响应、响应头和 cURL。

声明了 OAuth2 authorizationCode 的接口支持公共客户端 PKCE。将当前页面地址（含上下文路径，例如 https://example.com/demo/doc.html）注册为回调，令牌端点需允许浏览器访问。在内网 HTTP 上可手动输入 Authorization 值。鉴权信息只保存在当前页面内存中。

开发机使用自定义域名访问 Next 开发服务时，可通过环境变量 KNIFE4J_DEV_HOSTS 传入允许的主机名，多个名称用逗号分隔。


## MCP 文档与 Agent Playground

Spring MVC 应用可添加 `com.github.xiaoymin:knife4j-mcp-spring-boot-starter:5.0.0`，以 Java 21 或更高版本运行。MCP 页面入口为 `/doc-mcp.html`，可与原有 OpenAPI Starter 在同一应用及 context-path 下使用。配置及本地预览步骤见 [MCP Starter](knife4j-mcp-spring-boot-starter/README.md)。
