package com.github.xiaoymin.knife4j.spring.gateway;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.regex.Pattern;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.server.PathContainer.PathSegment;
import org.springframework.util.Assert;
import org.springframework.web.server.*;
import reactor.core.publisher.Mono;

final class GatewayBasicAuthFilter implements WebFilter {
    private final List<Pattern> protectedPaths = new ArrayList<>();
    private final byte[] credentials;

    GatewayBasicAuthFilter(Knife4jGatewayProperties properties) {
        var basic = properties.getBasic();
        Assert.hasText(basic.getUsername(), "knife4j.gateway.basic.username is required");
        Assert.hasText(basic.getPassword(), "knife4j.gateway.basic.password is required");
        credentials = (basic.getUsername() + ":" + basic.getPassword()).getBytes(StandardCharsets.UTF_8);
        protectedPaths.add(Pattern.compile(".*/(?:doc\\.html|v3/api-docs(?:\\.yaml)?(?:/.*)?)"));
        String documentPath = properties.getDiscover().getOas3().getUrl();
        protectedPaths.add(Pattern.compile(".*" + Pattern.quote(URI.create(documentPath).getPath()) + "(?:/.*)?"));
        for (var route : properties.getRoutes()) {
            protectedPaths.add(Pattern.compile(Pattern.quote(URI.create(route.getUrl()).getPath())));
        }
        if (basic.getInclude() != null) basic.getInclude().forEach(regex -> protectedPaths.add(Pattern.compile(regex)));
    }

    @Override
    public Mono<Void> filter(ServerWebExchange exchange, WebFilterChain chain) {
        var path = exchange.getRequest().getPath().pathWithinApplication().elements().stream()
                .map(element -> element instanceof PathSegment segment ? segment.valueToMatch() : element.value())
                .collect(java.util.stream.Collectors.joining()).replaceAll("/+", "/");
        if (protectedPaths.stream().noneMatch(pattern -> pattern.matcher(path).matches())) return chain.filter(exchange);
        String header = exchange.getRequest().getHeaders().getFirst(HttpHeaders.AUTHORIZATION);
        if (header != null && header.regionMatches(true, 0, "Basic ", 0, 6)) {
            try {
                if (MessageDigest.isEqual(credentials, Base64.getDecoder().decode(header.substring(6)))) {
                    return chain.filter(exchange.mutate().request(req -> req.headers(headers ->
                            headers.headerSet().removeIf(entry -> HttpHeaders.AUTHORIZATION.equalsIgnoreCase(entry.getKey())))).build());
                }
            } catch (IllegalArgumentException ignored) {
                // Malformed credentials receive the same challenge as missing credentials.
            }
        }
        exchange.getResponse().setStatusCode(HttpStatus.UNAUTHORIZED);
        exchange.getResponse().getHeaders().set(HttpHeaders.WWW_AUTHENTICATE, "Basic realm=\"Knife4j\", charset=\"UTF-8\"");
        return exchange.getResponse().setComplete();
    }
}
