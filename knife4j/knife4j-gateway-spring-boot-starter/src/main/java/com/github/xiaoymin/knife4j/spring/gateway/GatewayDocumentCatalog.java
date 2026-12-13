package com.github.xiaoymin.knife4j.spring.gateway;

import com.github.xiaoymin.knife4j.spring.gateway.discover.spi.GatewayServiceExcludeService;
import com.github.xiaoymin.knife4j.spring.gateway.enums.GatewayStrategy;
import com.github.xiaoymin.knife4j.spring.gateway.spec.v3.OpenAPI3Response;
import org.springframework.cloud.gateway.route.RouteDefinition;
import org.springframework.cloud.gateway.route.RouteDefinitionLocator;
import org.springframework.core.env.Environment;
import org.springframework.util.StringUtils;
import org.springframework.web.util.UriUtils;
import reactor.core.publisher.Mono;

import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.regex.Pattern;
import java.util.stream.Stream;

final class GatewayDocumentCatalog {
    record Group(String name, String url, String contextPath, int order) {}

    private final Knife4jGatewayProperties properties;
    private final RouteDefinitionLocator locator;
    private final List<GatewayServiceExcludeService> exclusions;
    private final Environment environment;

    GatewayDocumentCatalog(Knife4jGatewayProperties properties, RouteDefinitionLocator locator,
                          List<GatewayServiceExcludeService> exclusions, Environment environment) {
        this.properties = properties;
        this.locator = locator;
        this.exclusions = exclusions;
        this.environment = environment;
    }

    Mono<OpenAPI3Response> config(String base) {
        var discover = properties.getDiscover();
        boolean auto = properties.getStrategy() == GatewayStrategy.DISCOVER
                || (properties.getStrategy() == null && Boolean.TRUE.equals(discover.getEnabled()));
        var manual = properties.getRoutes().stream().map(route -> new Group(
                Objects.requireNonNullElse(route.getName(), Objects.requireNonNullElse(route.getServiceName(), route.getUrl())),
                absolute(route.getUrl()) ? route.getUrl() : join(base, route.getUrl()),
                route.getContextPath() == null ? null : join(base, route.getContextPath()), route.getOrder())).toList();
        var groups = auto ? locator.getRouteDefinitions().collectList().map(routes -> {
            var services = routes.stream().map(GatewayDocumentCatalog::serviceName).distinct().toList();
            var excluded = exclusions.stream()
                    .flatMap(rule -> rule.exclude(environment, properties, services).stream())
                    .map(s -> Pattern.compile(s, Pattern.CASE_INSENSITIVE)).toList();
            var found = routes.stream().filter(route -> excluded.stream().noneMatch(pattern ->
                            pattern.matcher(serviceName(route)).matches()))
                    .flatMap(route -> discovered(base, route));
            // Explicit entries take precedence when both sources advertise the same URL.
            Map<String, Group> byUrl = new LinkedHashMap<>();
            Stream.concat(manual.stream(), found).forEach(group -> byUrl.putIfAbsent(group.url(), group));
            return List.copyOf(byUrl.values());
        }) : Mono.just(manual);
        return groups.map(entries -> {
            var response = new OpenAPI3Response();
            response.setConfigUrl(join(base, "/v3/api-docs/swagger-config"));
            response.setUrls(entries.stream().sorted(Comparator.comparingInt(Group::order)).toList());
            response.setOauth2RedirectUrl(discover.getOas3().getOauth2RedirectUrl());
            response.setValidatorUrl(discover.getOas3().getValidatorUrl());
            response.setTagsSorter(properties.getTagsSorter().name());
            response.setOperationsSorter(properties.getOperationsSorter().name());
            return response;
        });
    }

    private Stream<Group> discovered(String base, RouteDefinition route) {
        var discover = properties.getDiscover();
        var custom = discover.getServiceConfig().get(serviceName(route));
        String label = custom != null && StringUtils.hasText(custom.getGroupName()) ? custom.getGroupName() : route.getId();
        int order = custom == null ? route.getOrder() : custom.getOrder();
        return route.getPredicates().stream().filter(p -> "Path".equalsIgnoreCase(p.getName()))
                .flatMap(p -> p.getArgs().values().stream()).flatMap(v -> Arrays.stream(v.split(",")))
                .map(String::trim).filter(path -> path.startsWith("/") && path.endsWith("/**"))
                .map(path -> path.substring(0, path.length() - 3))
                .filter(path -> !path.matches(".*[{}*?].*")).distinct().flatMap(prefix -> {
                    String context = join(base, prefix);
                    if (custom != null) context = join(context, custom.getContextPath());
                    final String server = context;
                    String url = join(server, discover.getOas3().getUrl());
                    if (custom == null || custom.getGroupNames() == null || custom.getGroupNames().isEmpty()) {
                        return Stream.of(new Group(label, url, server, order));
                    }
                    return custom.getGroupNames().stream().map(name -> new Group(name,
                            join(url, UriUtils.encodePathSegment(name, StandardCharsets.UTF_8)), server, order));
                });
    }

    private static String serviceName(RouteDefinition route) {
        var uri = route.getUri();
        return uri != null && "lb".equalsIgnoreCase(uri.getScheme()) && uri.getHost() != null
                ? uri.getHost() : route.getId();
    }

    private static boolean absolute(String url) {
        return url.startsWith("https://") || url.startsWith("http://");
    }

    private static String join(String left, String right) {
        String path = left.replaceAll("/+$", "") + "/" + (right == null ? "" : right.replaceAll("^/+", ""));
        return path.length() > 1 ? path.replaceAll("/+$", "") : path;
    }
}
