import type { NextApiRequest, NextApiResponse } from "next";

const origin = process.env.KNIFE4J_PREVIEW_ORIGIN;
const prefix = "/v3/api-docs";
function localDocument(path: string, origin: string) {
  const url = new URL(path, origin);
  if (
    url.origin !== origin ||
    !(url.pathname === prefix || /^\/v3\/api-docs\/[\w.-]+$/.test(url.pathname))
  )
    throw new Error("Unexpected document URL");
  return "/api/ais-docs?path=" + encodeURIComponent(url.pathname);
}

export default async function docs(req: NextApiRequest, res: NextApiResponse) {
  if (process.env.NODE_ENV !== "development") return res.status(404).end();
  if (req.method !== "GET") return res.status(405).end();
  if (!origin) return res.json({ url: "./mock/openapi.json" });
  const path = req.query.path || prefix + "/swagger-config";
  if (
    typeof path !== "string" ||
    !(path === prefix || /^\/v3\/api-docs\/[\w-]+$/.test(path))
  )
    return res.status(400).end();
  try {
    const upstream = await fetch(origin + path, {
      headers: { Accept: "application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(20000),
    });
    if (!upstream.ok) return res.status(upstream.status).end();
    const data = await upstream.json();
    if (path === prefix + "/swagger-config") {
      if (data.urls?.length)
        return res.json({
          urls: data.urls.map((group: { name: string; url: string }) => ({
            name: group.name,
            url: localDocument(group.url, origin),
          })),
        });
      return res.json({ url: localDocument(data.url || prefix, origin) });
    }
    return res.json(data);
  } catch {
    return res
      .status(502)
      .json({ error: "OpenAPI documentation service unavailable" });
  }
}
