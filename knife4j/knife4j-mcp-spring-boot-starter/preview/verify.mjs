// Run against preview/start.sh. Uses only Node's built-in fetch and test assertions.
import assert from "node:assert/strict";

const base = "http://127.0.0.1:3108";
const auth =
  "Basic " +
  Buffer.from("preview:" + process.env.KNIFE4J_PREVIEW_PASSWORD).toString(
    "base64",
  );
let cookie = "";
async function api(path, body, { method, isolated = false } = {}) {
  const response = await fetch(base + "/knife4j/mcp/" + path, {
    method: method ?? (body === undefined ? "GET" : "POST"),
    headers: {
      Authorization: auth,
      "X-Knife4j-MCP": "1",
      "Content-Type": "application/json",
      Cookie: isolated ? "" : cookie,
    },
    body: JSON.stringify(body),
  });
  if (!isolated && response.headers.has("set-cookie"))
    cookie = response.headers.get("set-cookie").split(";")[0];
  return response;
}

for (const path of [
  "/doc.html",
  "/doc-mcp.html",
  "/knife4j/mcp/groups",
  "/v3/api-docs/swagger-config",
]) {
  const r = await fetch(base + path);
  assert.equal(r.status, 401, path);
  assert.match(r.headers.get("www-authenticate"), /Basic realm="Knife4j"/);
}
for (const [group, server] of [
  ["library", "library-modern"],
  ["legacy", "library-legacy"],
]) {
  const prefix = "groups/" + group + "/";
  const tools = (await (await api(prefix + "tools")).json())[0].items;
  assert.equal(tools.length, 3); // the mock deliberately splits this list across two protocol pages
  const call = (path, name, args, extra = {}) =>
    api(prefix + path, { serverId: server, name, arguments: args, ...extra });
  const result = await (
    await call("tools/call", "search_documents", { query: "" })
  ).json();
  assert.equal(result.result.structuredContent.documents.length, 3);
  assert.equal(
    (await call("tools/call", "search_documents", { limit: 0 })).status,
    400,
  );
  assert.equal(
    (await call("tools/call", "preview_note", { title: "check" })).status,
    409,
  );
  assert.equal(
    (
      await call(
        "tools/call",
        "preview_note",
        { title: "check" },
        { confirmed: true },
      )
    ).status,
    200,
  );
  assert.equal(
    (await (await call("prompts/get", "summarize", { topic: "test" })).json())
      .result.messages[0].role,
    "user",
  );
  assert.equal(
    (
      await (
        await call(
          "resources/read",
          "",
          { id: "spring" },
          { template: "library://documents/{id}" },
        )
      ).json()
    ).result.contents[0].uri,
    "library://documents/spring",
  );
}
const session = (
  await (await api("playground/sessions", { groupId: "library" })).json()
).id;
try {
  for (let turn = 0; turn < 2; turn++) {
    const run = (
      await (
        await api("playground/sessions/" + session + "/runs", {
          message: "列出文档",
          modelId: "preview",
        })
      ).json()
    ).id;
    const path = "playground/runs/" + run;
    const stream = (await (await api(path + "/events")).text())
      .split("\n")
      .filter((l) => l.startsWith("data:"))
      .map((l) => JSON.parse(l.slice(5)));
    assert.equal(stream.at(-1).type, "run.finished");
    assert(stream.some((e) => e.type === "tool.finished"));
    assert(stream.some((e) => e.type === "message.delta"));
    const raw = await (await api(path + "/raw")).json();
    assert.equal(raw.length, 2);
    assert.equal(raw[0].request.messages.length, 1 + turn * 4);
    const messages = raw[1].request.messages;
    assert.equal(
      messages.at(-1).tool_call_id,
      messages.at(-2).tool_calls[0].id,
    );
    assert.equal(
      (await api(path + "/raw", undefined, { isolated: true })).status,
      404,
    );
  }
} finally {
  await api("playground/sessions/" + session, undefined, { method: "DELETE" });
}
console.log(
  "Basic Auth, Modern/Legacy discovery and calls, validation, approval, streaming, multi-turn and session isolation passed.",
);
