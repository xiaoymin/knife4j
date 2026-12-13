package com.github.xiaoymin.knife4j.spring.gateway;

import com.github.xiaoymin.knife4j.spring.gateway.discover.spi.GatewayServiceExcludeService;
import com.github.xiaoymin.knife4j.spring.gateway.discover.spi.impl.DefaultGatewayServiceExcludeService;
import com.github.xiaoymin.knife4j.spring.gateway.spec.v3.OpenAPI3Response;
import java.util.List;
import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnClass;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.cloud.gateway.route.RouteDefinitionLocator;
import org.springframework.context.annotation.Bean;
import org.springframework.core.env.Environment;
import org.springframework.http.MediaType;
import org.springframework.web.reactive.function.server.RouterFunction;
import org.springframework.web.reactive.function.server.RouterFunctions;
import org.springframework.web.reactive.function.server.ServerResponse;
import org.springframework.web.server.WebFilter;

@AutoConfiguration
@ConditionalOnClass(RouteDefinitionLocator.class)
@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.REACTIVE)
@ConditionalOnProperty(prefix = "knife4j.gateway", name = "enabled", havingValue = "true")
@EnableConfigurationProperties(Knife4jGatewayProperties.class)
public class Knife4jGatewayAutoConfiguration {

    @Bean
    @ConditionalOnMissingBean(DefaultGatewayServiceExcludeService.class)
    DefaultGatewayServiceExcludeService gatewayServiceExcludeService() {
        return new DefaultGatewayServiceExcludeService();
    }

    @Bean
    RouterFunction<ServerResponse> knife4jGatewayRoutes(Knife4jGatewayProperties properties,
            RouteDefinitionLocator locator, List<GatewayServiceExcludeService> exclusions, Environment environment) {
        var catalog = new GatewayDocumentCatalog(properties, locator, exclusions, environment);
        return RouterFunctions.route().GET("/v3/api-docs/swagger-config", request ->
                ServerResponse.ok().contentType(MediaType.APPLICATION_JSON)
                        .body(catalog.config(request.requestPath().contextPath().value()),
                                OpenAPI3Response.class)).build();
    }

    @Bean
    @ConditionalOnProperty(prefix = "knife4j.gateway.basic", name = "enable", havingValue = "true")
    WebFilter knife4jGatewayBasicAuth(Knife4jGatewayProperties properties) {
        return new GatewayBasicAuthFilter(properties);
    }
}
