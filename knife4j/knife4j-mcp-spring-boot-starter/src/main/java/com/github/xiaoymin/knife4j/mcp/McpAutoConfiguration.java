package com.github.xiaoymin.knife4j.mcp;

import jakarta.servlet.*;
import jakarta.servlet.http.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;
import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.*;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.core.Ordered;

@AutoConfiguration
@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
@EnableConfigurationProperties(McpSettings.class)
public class McpAutoConfiguration {
  @Bean
  FilterRegistrationBean<Filter> knife4jDocumentationFilter(
      McpSettings settings, org.springframework.core.env.Environment env) {
    var basic = settings.basic();
    if (settings.available()
        && (!basic.enable()
            || basic.username() == null
            || basic.username().isBlank()
            || basic.password() == null
            || basic.password().isBlank()
            || Set.of("123321", "admin", "password").contains(basic.password())))
      throw new IllegalArgumentException(
          "Configure explicit knife4j.basic credentials before enabling MCP");
    if (basic.enable()
        && (basic.username() == null
            || basic.password() == null
            || basic.username().isBlank()
            || basic.password().isBlank()))
      throw new IllegalArgumentException("Empty Knife4j Basic credentials");
    String expected =
        "Basic "
            + Base64.getEncoder()
                .encodeToString(
                    (basic.username() + ":" + basic.password()).getBytes(StandardCharsets.UTF_8));
    var filter =
        new FilterRegistrationBean<Filter>(
            (request, response, chain) -> {
              var req = (HttpServletRequest) request;
              var res = (HttpServletResponse) response;
              // The servlet container matches the canonical path before dispatching to this filter.
              String route = req.getServletPath();
              boolean mcp = route.startsWith("/knife4j/mcp") || route.equals("/doc-mcp.html");
              if (!settings.enable() || settings.production() || (mcp && !settings.available())) {
                res.sendError(404);
                return;
              }
              res.setHeader("Cache-Control", "no-store");
              if (basic.enable()
                  && !MessageDigest.isEqual(
                      expected.getBytes(StandardCharsets.UTF_8),
                      Objects.toString(req.getHeader("Authorization"), "")
                          .getBytes(StandardCharsets.UTF_8))) {
                res.setHeader("WWW-Authenticate", "Basic realm=\"Knife4j\", charset=\"UTF-8\"");
                res.setStatus(401);
                return;
              }
              if (mcp && !Set.of("GET", "HEAD").contains(req.getMethod())) {
                String origin = req.getHeader("Origin");
                String self = req.getScheme() + "://" + req.getHeader("Host");
                if (!"1".equals(req.getHeader("X-Knife4j-MCP"))
                    || (origin != null && !origin.equals(self))) {
                  res.sendError(403);
                  return;
                }
              }
              chain.doFilter(request, response);
            });
    String docs = env.getProperty("springdoc.api-docs.path", "/v3/api-docs");
    filter.addUrlPatterns(
        "/doc.html", "/doc-mcp.html", "/knife4j/mcp/*", docs, docs + "/*", docs + ".yaml");
    filter.setOrder(Ordered.HIGHEST_PRECEDENCE + 10);
    return filter;
  }

  @Bean
  @ConditionalOnProperty(name = "knife4j.mcp.enable", havingValue = "true")
  McpGateway knife4jMcpGateway(McpSettings settings) {
    return new McpGateway(settings);
  }

  @Bean
  @ConditionalOnProperty(name = "knife4j.mcp.enable", havingValue = "true")
  Playground knife4jPlayground(McpGateway gateway) {
    return new Playground(gateway);
  }

  @Bean
  @ConditionalOnProperty(name = "knife4j.mcp.enable", havingValue = "true")
  McpEndpoint knife4jMcpEndpoint(McpGateway gateway, Playground playground) {
    return new McpEndpoint(gateway, playground);
  }
}
