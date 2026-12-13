import { networkInterfaces } from "node:os";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL(".", import.meta.url));
const localAddresses = Object.values(networkInterfaces())
  .flat()
  .flatMap((address) => (address?.family === "IPv4" ? [address.address] : []));

export default {
  ...(process.env.NODE_ENV === "development"
    ? {
        async redirects() {
          const destination = process.env.KNIFE4J_MCP_PREVIEW_URL;
          return destination
            ? [{ source: "/doc-mcp.html", destination, permanent: false }]
            : [];
        },
        async rewrites() {
          return [
            { source: "/doc.html", destination: "/doc" },
            { source: "/doc-mcp.html", destination: "/doc-mcp" },
          ];
        },
      }
    : { output: "export" }),
  turbopack: { root },
  outputFileTracingRoot: root,
  webpack(config, { dev, isServer }) {
    // Lazy editor chunks resolve beside doc.html under any servlet context.
    if (!dev && !isServer)
      config.output.publicPath = "./webjars/knife4j/5/_next/";
    return config;
  },
  agentRules: false,
  allowedDevOrigins: [
    ...localAddresses,
    ...(process.env.KNIFE4J_DEV_HOSTS || "").split(",").filter(Boolean),
  ],
  assetPrefix:
    process.env.NODE_ENV === "production" ? "/webjars/knife4j/5" : undefined,
  devIndicators: false,
};
