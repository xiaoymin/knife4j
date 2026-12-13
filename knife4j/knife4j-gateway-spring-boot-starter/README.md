# Spring Cloud Gateway 文档聚合

在已有的 Spring Cloud Gateway Server WebFlux 应用中添加以下依赖。Boot 3.5 和 Boot 4 使用同一坐标，网关框架版本由业务项目的 Spring Cloud BOM 管理。下游服务各自提供 springdoc 的 OpenAPI 3 文档。

```xml
<dependency>
  <groupId>com.github.xiaoymin</groupId>
  <artifactId>knife4j-gateway-spring-boot-starter</artifactId>
  <version>5.0.0</version>
</dependency>
```

## 从网关路由发现分组

假设网关已有 `/orders/**` 和 `/catalog/**` 两条路由，并在转发时通过 `StripPrefix=1` 去掉服务前缀。加入以下配置后访问网关的 `/doc.html`，可在左上角选择对应服务。

```yaml
knife4j:
  gateway:
    enabled: true
    strategy: discover
```

页面请求 `/v3/api-docs/swagger-config` 获取分组，通过 `/orders/v3/api-docs` 和 `/catalog/v3/api-docs` 读取定义。调用示例和在线调试使用分组的网关前缀，例如 `/orders/ping`。默认关闭聚合。

发现模式读取 Gateway 当前的路由定义，支持配置路由、动态路由和通过注册中心生成的路由。能从 `Path=/前缀/**` 推导服务地址时自动建组。对于 Java DSL 路由、含路径变量的前缀或特殊重写规则，可直接补充手工分组。

```yaml
knife4j:
  gateway:
    enabled: true
    strategy: discover
    discover:
      excluded-services: [internal-service]
      oas3:
        url: /v3/api-docs
      service-config:
        orders:
          group-names: [public, admin]
          order: 1
```

`service-config` 使用负载均衡 URI 中的服务名，HTTP 路由使用路由 ID。`group-names` 对应下游 springdoc 的分组名。以上配置生成 `/orders/v3/api-docs/public` 和 `/orders/v3/api-docs/admin`。

## 手工指定分组

```yaml
knife4j:
  gateway:
    enabled: true
    strategy: manual
    routes:
      - name: 订单
        url: /orders/v3/api-docs/public
        context-path: /orders
        order: 1
      - name: 商品
        url: /catalog/v3/api-docs
        context-path: /catalog
        order: 2
```

`url` 是浏览器能访问的文档地址，`context-path` 是调试业务接口的网关前缀。配置路径相对于网关应用上下文。例如网关本身在 `/edge` 下时，页面为 `/edge/doc.html`，订单调试前缀为 `/edge/orders`。使用默认策略时按手工配置聚合，也可用 `discover.enabled: true` 启用发现模式。

## 文档 Basic 认证

```yaml
knife4j:
  gateway:
    enabled: true
    basic:
      enable: true
      username: ${DOCS_USERNAME}
      password: ${DOCS_PASSWORD}
```

认证覆盖页面、聚合配置和网关下的 OpenAPI 文档。额外的自定义路径可通过 `basic.include` 配置正则。业务接口使用业务服务自身的鉴权。
