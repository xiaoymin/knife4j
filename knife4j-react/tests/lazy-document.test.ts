import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import {
  loadSpec,
  operationCatalog,
  resolveOperation,
  resolveDocument,
  resolveModel,
} from "../app/openapi";

for (const version of ["3.0.3", "3.1.0"]) {
  test(
    version +
      " loads the catalog before resolving operation and model references",
    async () => {
      const requests: string[] = [];
      const schema = (name: string) => ({ $ref: "./" + name + ".json" });
      const get = (name: string) => ({
        summary: name,
        responses: {
          "200": {
            description: "OK",
            content: { "application/json": { schema: schema(name) } },
          },
        },
      });
      const paths = Object.fromEntries(
        Array.from({ length: 499 }, (_, i) => [
          "/items/" + i,
          { get: get("first") },
        ]),
      );
      const document = {
        openapi: version,
        info: { title: "Catalog", version: "1" },
        paths: { ...paths, "/alias": { $ref: "./path.json" } },
        components: { schemas: { Model: schema("model") } },
      };
      const server = createServer((req, res) => {
        requests.push(req.url!);
        res.setHeader("Content-Type", "application/json");
        res.end(
          JSON.stringify(
            req.url === "/doc"
              ? document
              : req.url === "/path.json"
                ? { get: get("second") }
                : { type: "string", description: req.url },
          ),
        );
      });
      await new Promise<void>((resolve) =>
        server.listen(0, "127.0.0.1", resolve),
      );
      try {
        const url =
          "http://127.0.0.1:" + (server.address() as AddressInfo).port + "/doc";
        Object.assign(globalThis, {
          window: globalThis,
          location: new URL(url),
        });
        const doc = await loadSpec(
          url,
          new AbortController().signal,
          "invalid",
          "/gateway",
        );
        const entries = operationCatalog({
          paths: doc.paths,
          openapi: version,
        });
        assert.equal(entries.length, 500);
        assert.deepEqual(requests, ["/doc", "/path.json"]);
        const detail = await resolveOperation(doc, entries[0]);
        assert.deepEqual(detail.spec.paths[entries[0].path].servers, [
          { url: "/gateway" },
        ]);
        assert.match(JSON.stringify(detail.entry.op.responses), /first\.json/);
        assert.ok(requests.includes("/first.json"));
        assert.ok(
          !requests.includes("/second.json") &&
            !requests.includes("/model.json"),
        );
        const model = await resolveModel(doc, "Model");
        assert.equal(
          typeof model === "object" && model.description,
          "/model.json",
        );
        assert.ok(!requests.includes("/second.json"));
        const alias = await resolveOperation(doc, entries.at(-1)!);
        assert.equal(alias.entry.op.summary, "second");
        assert.ok(requests.includes("/second.json"));
        assert.equal(
          Object.keys((await resolveDocument(doc)).paths).length,
          500,
        );
      } finally {
        await new Promise<void>((resolve, reject) =>
          server.close((err) => (err ? reject(err) : resolve())),
        );
      }
    },
  );
}

test("one local operation resolves transitive schemas without importing unrelated paths or components", async () => {
  Object.assign(globalThis, {
    window: globalThis,
    location: new URL("http://localhost/"),
  });
  const ref = (name: string) => ({ $ref: "#/components/schemas/" + name });
  const response = {
    description: "OK",
    content: { "application/json": { schema: ref("Page") } },
  };
  const spec = {
    openapi: "3.1.0",
    info: { title: "Local", version: "1" },
    paths: {
      "/single": { get: { responses: { 200: response } } },
      "/unused": { post: { responses: {} } },
    },
    components: {
      schemas: {
        Page: { type: "array", items: ref("Row") },
        Row: { type: "string" },
        Unused: { type: "integer" },
      },
    },
  };
  const doc = {
    spec,
    paths: spec.paths,
    source: "http://localhost/doc",
    gatewayContext: undefined,
  };
  const detail = await resolveOperation(doc, operationCatalog(spec)[0]);
  assert.deepEqual(Object.keys(detail.spec.paths), ["/single"]);
  assert.deepEqual(Object.keys(detail.spec.components!.schemas!).sort(), [
    "Page",
    "Row",
  ]);
  const body =
    detail.entry.op.responses["200"].content!["application/json"].schema;
  assert.equal(
    typeof body === "object" && (body.items as { type: string }).type,
    "string",
  );
});
