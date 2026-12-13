import type { SchemaDefinition } from "../openapi";

export const kinds = ["tools", "prompts", "resources", "templates"] as const;
export type Kind = (typeof kinds)[number];
export type NativeItem = {
  name: string;
  title?: string;
  description?: string;
  uri?: string;
  uriTemplate?: string;
  mimeType?: string;
  inputSchema?: SchemaDefinition;
  outputSchema?: SchemaDefinition;
  arguments?: { name: string; description?: string; required?: boolean }[];
};
export type Entry = {
  item: NativeItem;
  server: string;
  kind: Kind;
  key: string;
};
export type Listing = { serverId: string; status: string; items: NativeItem[] };
export type Group = {
  id: string;
  name: string;
  servers: { id: string; protocolVersion: string }[];
};
export type Config = { groups: Group[]; debug: boolean; playground: boolean };
export class McpApiError extends Error {
  constructor(readonly status: number, readonly detail: string) {
    super(status + " " + detail);
  }
}
export const root = "./knife4j/mcp/";
export async function api<T>(
  path: string,
  body?: unknown,
  method = body === undefined ? "GET" : "POST",
): Promise<T> {
  const response = await fetch(root + path, {
    method,
    credentials: "same-origin",
    cache: "no-store",
    headers:
      method === "GET"
        ? {}
        : { "Content-Type": "application/json", "X-Knife4j-MCP": "1" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) {
    let detail = response.statusText;
    try {
      const error = JSON.parse(text);
      detail = error.error || error.message || detail;
    } catch {}
    throw new McpApiError(response.status, detail);
  }
  return JSON.parse(text || "null");
}
