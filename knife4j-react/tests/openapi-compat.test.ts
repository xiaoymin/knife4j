import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { type AddressInfo } from "node:net";
import { createServer as httpServer } from "node:http";
import { loadSpec, operationCatalog, resolveOperation, operations, sample, withGatewayServer, type Spec } from "../app/openapi";
import { children } from "../app/doc/schema-fields";
import {
  initialBody,
  initialDraft,
  requestBody,
  requestTarget,
} from "../app/doc/request-draft";
import { requestCode, responseExample } from "../app/doc/example-code";

test("required request fields lead each group without reordering peers or array items", () => {
  const names = ["note", "code", "remark", "file"];
  const required = ["file", "code"];
  const ordered = ["code", "file", "note", "remark"];
  const schema = {
    type: "object",
    properties: Object.fromEntries(names.map((name) => [name, { type: "string" }])),
    required,
  };
  const parameters = ["query", "header", "cookie"].flatMap((location) =>
    names.map((name) => ({ name, in: location, required: required.includes(name) })),
  );
  const spec: Spec = {
    openapi: "3.1.0",
    info: { title: "Order", version: "1" },
    paths: { "/sort": { post: { parameters, responses: {} } } },
  };
  const [entry] = operations(spec);
  for (const location of ["query", "header", "cookie"])
    assert.deepEqual(entry.params.filter((p) => p.in === location).map((p) => p.name), ordered);
  const draft = initialDraft(entry, [{ location: "header", name: "code", value: "shared" }]);
  assert.deepEqual(draft.query.map((r) => r.name), ordered);
  assert.deepEqual(draft.headers.map((r) => r.name), ordered);
  assert.equal(draft.headers[0].value, "shared");
  assert.deepEqual(children(schema, undefined, "request").map((f) => f.name), ordered);
  for (const media of ["multipart/form-data", "application/x-www-form-urlencoded"]) {
    const { rows } = initialBody({ [media]: { schema } }, media);
    assert.deepEqual(rows.map((r) => r.name), ordered);
    assert.deepEqual(rows.map((r) => r.enabled), [true, true, false, false]);
  }
  const example = [{ note: "one", code: 2 }, { note: "two", code: 1 }];
  const media = "application/json";
  const { raw } = initialBody({
    [media]: { schema: { type: "array", items: schema }, example },
  }, media);
  assert.deepEqual(JSON.parse(raw), example);
  assert.deepEqual(Object.keys(JSON.parse(raw)[0]), ["code", "note"]);
  assert.deepEqual(Object.keys(example[0]), ["note", "code"]);
  assert.deepEqual(Object.keys(schema.properties), names);
});

function fixture(version: string) {
  const modern = !version.startsWith("3.0.");
  const count = modern
    ? { type: ["integer", "null"], exclusiveMinimum: 0 }
    : { type: "integer", nullable: true, minimum: 0, exclusiveMinimum: true };
  const model = {
    type: "object",
    properties: {
      count,
      id: { type: "integer", readOnly: true },
      password: { type: "string", writeOnly: true },
    },
  };
  const ref = {
    $ref: "#/components/schemas/Model",
    ...(modern && { description: "schema sibling" }),
  };
  return {
    openapi: version,
    info: { title: "Compatibility", version: "app-v7" },
    components: { schemas: { Model: model } },
    paths: {
      "/echo/{id}": {
        parameters: [
          {
            name: "id",
            in: "path",
            required: true,
            schema: { $ref: "./types.json#/identifier" },
          },
        ],
        post: {
          parameters: [
            {
              name: "tags",
              in: "query",
              schema: { type: "array", items: { type: "string" } },
              examples: { list: { value: ["a", "b"] } },
              style: "form",
              explode: true,
            },
            {
              name: "filter",
              in: "query",
              content: {
                "application/json": {
                  schema: { type: "object" },
                  examples: { saved: { value: { enabled: false } } },
                },
              },
            },
          ],
          requestBody: { content: { "application/json": { schema: ref } } },
          responses: {
            "200": {
              description: "ok",
              content: { "application/json": { schema: ref } },
            },
            "400": {
              description: "invalid",
              content: {
                "application/json": { examples: { empty: { value: null } } },
              },
            },
          },
        },
      },
    },
  };
}
let base: string;
const server = httpServer(async (req, res) => {
  const path = new URL(req.url!, base);
  if (path.pathname === "/types.json") {
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ identifier: { type: "integer", default: 9 } }));
    return;
  }
  if (path.pathname === "/echo/9") {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk);
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        tags: path.searchParams.getAll("tags"),
        filter: path.searchParams.get("filter"),
        body: JSON.parse(Buffer.concat(chunks).toString()),
      }),
    );
    return;
  }
  const version = path.pathname.slice(1);
  if (path.searchParams.has("yaml")) {
    res.setHeader("Content-Type", "application/yaml");
    res.end(
      "openapi: " +
        version +
        '\ninfo: {title: YAML, version: "1"}\npaths: {}\n',
    );
  } else {
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(fixture(version)));
  }
});
before(async () => {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  Object.assign(globalThis, { window: globalThis, location: new URL(base) });
});
after(
  () =>
    new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    ),
);
for (const version of [
  "3.0.0",
  "3.0.1",
  "3.0.2",
  "3.0.3",
  "3.0.4",
  "3.1.0",
  "3.1.1",
  "3.1.2",
  "3.2.0",
  "3.2.1",
]) {
  test(version + " preview and request", async () => {
    const doc = await loadSpec(
      base + "/" + version,
      new AbortController().signal,
      "invalid",
    );
    const { source } = doc;
    const { spec, entry } = await resolveOperation(doc, operationCatalog(doc.spec)[0]);
    const media = entry.op.requestBody!.content["application/json"];
    assert.equal(
      typeof media.schema === "object" && media.schema.description,
      version.startsWith("3.0.") ? undefined : "schema sibling",
    );
    const draft = initialDraft(entry, []);
    const url = requestTarget(entry, spec, "/", source, draft.paths);
    for (const row of draft.query.filter((row) => row.enabled))
      url.searchParams.append(row.name, row.value);
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": draft.media },
      body: requestBody(draft, media.schema),
    });
    assert.deepEqual(await response.json(), {
      tags: ["a", "b"],
      filter: '{"enabled":false}',
      body: { count: 1, password: "string" },
    });
    assert.deepEqual(
      JSON.parse(
        responseExample(
          entry.op.responses["200"].content!["application/json"],
          "application/json",
        ).text,
      ),
      { count: 1, id: 0 },
    );
    assert.equal(
      responseExample(
        entry.op.responses["400"].content!["application/json"],
        "application/json",
      ).text,
      "null",
    );
    const curl = requestCode(entry, spec, source, "/", "application/json");
    assert.match(curl, /tags=a&tags=b/);
    assert.match(curl, /filter=%7B%22enabled%22%3Afalse%7D/);
    assert.match(curl, /"count": 1/);
  });
}
test("YAML inputs and unsupported versions", async () => {
  for (const version of ["3.0.1", "3.1.0"]) {
    const { spec } = await loadSpec(
      base + "/" + version + "?yaml",
      new AbortController().signal,
      "invalid",
    );
    assert.equal(spec.info.title, "YAML");
  }
  await assert.rejects(
    loadSpec(base + "/2.0", new AbortController().signal, "invalid"),
    /invalid/,
  );
});
test("JSON Schema examples, boolean schemas and tuples", () => {
  assert.deepEqual(
    sample({
      type: "array",
      prefixItems: [
        { const: false },
        { type: ["integer", "null"], examples: [0] },
      ],
      items: false,
    }),
    [false, 0],
  );
  assert.equal(
    sample({ type: ["string", "null"], example: null, default: "other" }),
    null,
  );
  assert.equal(sample(false), undefined);
});

test("multipart file encodings and base64 JSON use different wire representations", async () => {
  for (const modern of [false, true]) {
    const mime = "multipart/form-data";
    const media = {
      schema: {
        type: "object",
        properties: {
          files: {
            type: "array",
            items: modern ? {} : { type: "string", format: "binary" },
          },
        },
      },
      ...(modern
        ? { encoding: { files: { contentType: "application/octet-stream" } } }
        : {}),
    };
    const op = { requestBody: { content: { [mime]: media } }, responses: {} };
    const [entry] = operations({
      openapi: modern ? "3.1.0" : "3.0.3",
      info: { title: "Upload", version: "1" },
      paths: { "/upload": { post: op } },
    });
    const draft = initialDraft(entry, []);
    assert.equal(draft.body.rows[0].kind, "file");
    assert.equal(draft.body.rows[0].multiple, true);
    draft.body.rows[0].files = [
      new File(["abc"], "one.txt", { type: "text/plain" }),
      new File(["123"], "two.txt"),
    ];
    const request = new Request(base + "/upload", {
      method: "POST",
      body: requestBody(draft, media.schema),
    });
    assert.match(
      request.headers.get("Content-Type")!,
      /^multipart\/form-data; boundary=/,
    );
    const files = (await request.formData()).getAll("files") as File[];
    assert.deepEqual(
      files.map((f) => f.name),
      ["one.txt", "two.txt"],
    );
    assert.equal(await files[0].text(), "abc");
    assert.equal(
      files[0].type,
      modern ? "application/octet-stream" : "text/plain",
    );
  }
  const schema = { type: "string", contentEncoding: "base64", example: "YWJj" };
  const op = {
    requestBody: { content: { "application/json": { schema } } },
    responses: {},
  };
  const [entry] = operations({
    openapi: "3.1.0",
    info: { title: "Base64", version: "1" },
    paths: { "/": { post: op } },
  });
  assert.equal(requestBody(initialDraft(entry, []), schema), '"YWJj"');
});

test("gateway examples and debug requests use the public route even with operation servers", () => {
  const internal = [{ url: "http://inventory.internal:8080" }];
  const original: Spec = {
    openapi: "3.1.0", info: { title: "Inventory", version: "1" }, servers: internal,
    paths: { "/ping": { servers: internal, get: { servers: internal, responses: {} } } },
  };
  const spec = withGatewayServer(original, "/edge/inventory");
  const [entry] = operations(spec);
  const source = "https://example.org/edge/inventory/v3/api-docs";
  const expected = "https://example.org/edge/inventory/ping";
  assert.equal(requestTarget(entry, spec, "/edge/inventory", source, []).href, expected);
  assert.ok(requestCode(entry, spec, source, "/edge/inventory", "").includes(expected));
  assert.deepEqual(original.paths["/ping"].get?.servers, internal);
});
