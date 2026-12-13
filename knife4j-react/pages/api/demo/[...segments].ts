import type { NextApiRequest, NextApiResponse } from "next";
import definition from "../../../public/mock/openapi.json";

export const config = { api: { bodyParser: false } };
type MockOperation = {
  parameters?: { name: string; in: string }[];
  responses: Record<
    string,
    { content: Record<string, { example: { data?: unknown; error?: string } }> }
  >;
};
const routes = Object.entries(definition.paths).map(([path, methods]) => ({
  parts: path.slice(1).split("/"),
  methods: methods as Record<string, MockOperation>,
}));

export default async function demo(req: NextApiRequest, res: NextApiResponse) {
  if (process.env.NODE_ENV !== "development" || process.env.KNIFE4J_DISABLE_OPENAPI_MOCK === "true") return res.status(404).end();
  const { segments, ...query } = req.query;
  if (!Array.isArray(segments)) return res.status(404).end();
  const route = routes.find(
    (r) =>
      r.parts.length === segments.length &&
      r.parts.every((p, i) => p.startsWith("{") || p === segments[i]),
  );
  if (!route) return res.status(404).end();
  const op = route.methods[(req.method || "").toLowerCase()];
  if (!op) return res.status(405).end();
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const bytes = Buffer.from(chunk);
    size += bytes.length;
    if (size > 8 * 1024 * 1024)
      return res.status(413).json({ error: "Mock upload limit: 8 MiB" });
    chunks.push(bytes);
  }
  const type = req.headers["content-type"] || "";
  let body: unknown = null;
  try {
    if (size) {
      const payload = new Response(Buffer.concat(chunks), {
        headers: { "Content-Type": type },
      });
      if (type.includes("form-data") || type.includes("urlencoded")) {
        const values = await payload.formData();
        body = Object.fromEntries(
          [...new Set(values.keys())].map((key) => {
            const items = values
              .getAll(key)
              .map((v) =>
                typeof v === "string"
                  ? v
                  : { name: v.name, type: v.type, size: v.size },
              );
            return [key, items.length === 1 ? items[0] : items];
          }),
        );
      } else
        body = type.includes("json")
          ? await payload.json()
          : await payload.text();
    }
  } catch {
    return res.status(400).json({ error: "Invalid request body" });
  }
  const [status, response] = Object.entries(op.responses)[0];
  const headers = Object.fromEntries(
    (op.parameters || [])
      .filter((p) => p.in === "header")
      .map((p) => [p.name, req.headers[p.name.toLowerCase()]]),
  );
  res
    .status(Number(status))
    .json({
      data: response.content["application/json"].example.data,
      received: {
        method: req.method,
        path: "/" + segments.join("/"),
        query,
        headers,
        contentType: type,
        body,
      },
    });
}
