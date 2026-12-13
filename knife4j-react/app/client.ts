// The browser distribution uses window during initialization. Load it on the first client request.
export function swaggerClient(): typeof import("swagger-client/dist/swagger-client.browser.min.js").default {
  return require("swagger-client/dist/swagger-client.browser.min.js");
}
