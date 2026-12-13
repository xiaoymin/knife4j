// Development-only MCP servers and deterministic Chat Completions fixture.
import http from "node:http";
const books = [
  {
    id: "api-design",
    title: "接口设计指南",
    summary: "接口设计从资源命名、参数校验和响应结构的一致性开始。",
  },
  {
    id: "knowledge",
    title: "知识库使用手册",
    summary: "知识库支持文档检索、目录浏览和协作维护。",
  },
  {
    id: "spring",
    title: "Spring 集成指南",
    summary: "通过 Starter 嵌入文档与调试界面。",
  },
];
const text = (value) => ({ type: "text", text: value });
const tools = [
  {
    name: "search_documents",
    title: "检索文档",
    description: "按关键词检索团队知识库，返回匹配的文档标题和摘要。",
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "文档标题或关键词，可留空浏览全部。",
          default: "",
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 10,
          default: 3,
          description: "最多返回的文档数。",
        },
      },
      required: ["query"],
    },
    outputSchema: {
      type: "object",
      properties: { documents: { type: "array", items: { type: "object" } } },
      required: ["documents"],
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "get_document",
    title: "读取文档",
    description: "按文档编号读取一份文档。",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", default: "api-design", description: "文档编号" },
      },
      required: ["id"],
    },
  },
  {
    name: "preview_note",
    title: "生成便笺草稿",
    description: "确认调用后返回草稿，仅保存在本次响应中。",
    inputSchema: {
      type: "object",
      properties: { title: { type: "string", default: "接口联调记录" } },
      required: ["title"],
    },
  },
];
const prompt = {
  name: "summarize",
  title: "文档摘要",
  description: "构造一条用于总结文档的提示词。",
  arguments: [{ name: "topic", description: "要总结的主题", required: true }],
};
const resource = {
  uri: "library://catalog",
  name: "catalog",
  title: "文档目录",
  mimeType: "application/json",
  description: "当前可用的文档索引。",
};
const template = {
  uriTemplate: "library://documents/{id}",
  name: "document",
  title: "按编号读取",
  mimeType: "text/plain",
  description: "传入文档编号以获取摘要。",
};
const caps = { tools: {}, prompts: {}, resources: {} };
function rpc(method, p, modern) {
  switch (method) {
    case "server/discover":
      return {
        supportedVersions: ["2026-07-28"],
        capabilities: caps,
        serverInfo: { name: "library", version: "1.0.0" },
      };
    case "initialize":
      return {
        protocolVersion: "2025-11-25",
        capabilities: caps,
        serverInfo: { name: "library", version: "1.0.0" },
      };
    case "ping":
      return {};
    case "tools/list":
      return p.cursor
        ? { tools: tools.slice(2) }
        : { tools: tools.slice(0, 2), nextCursor: "2" };
    case "prompts/list":
      return { prompts: [prompt] };
    case "resources/list":
      return { resources: [resource] };
    case "resources/templates/list":
      return { resourceTemplates: [template] };
    case "tools/call": {
      const a = p.arguments || {};
      if (p.name === "search_documents") {
        const documents = books
          .filter((b) => (b.title + b.summary).includes(a.query || ""))
          .slice(0, a.limit || 3);
        return {
          content: [
            text(documents.map((b) => b.title).join("、") || "没有匹配文档"),
          ],
          structuredContent: { documents },
          isError: false,
        };
      }
      if (p.name === "preview_note")
        return { content: [text("草稿 · " + a.title)] };
      const doc = books.find((b) => b.id === a.id);
      return { content: [text(doc?.summary || "文档不存在")], isError: !doc };
    }
    case "prompts/get":
      return {
        messages: [
          {
            role: "user",
            content: text("请总结以下主题：" + p.arguments.topic),
          },
        ],
      };
    case "resources/read": {
      const doc = books.find((b) => p.uri === "library://documents/" + b.id);
      if (!doc && p.uri !== resource.uri) throw Error("Unknown resource");
      return {
        contents: [
          {
            uri: p.uri,
            mimeType: doc ? "text/plain" : "application/json",
            text: doc ? doc.summary : JSON.stringify(books),
          },
        ],
      };
    }
    default:
      throw Error("Method not found");
  }
}
async function chat(req, res) {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-store",
  });
  const chunk = (delta, finish_reason = null) =>
    res.write(
      "data: " +
        JSON.stringify({ choices: [{ index: 0, delta, finish_reason }] }) +
        "\n\n",
    );
  const last = req.messages.at(-1);
  if (last.role === "user" && req.tools?.length) {
    const note = last.content.includes("草稿");
    const name = note ? "preview_note" : "search_documents";
    chunk({
      role: "assistant",
      tool_calls: [
        {
          index: 0,
          id: "call_" + Date.now(),
          type: "function",
          function: {
            name,
            arguments: JSON.stringify(
              note ? { title: "联调记录" } : { query: "", limit: 3 },
            ),
          },
        },
      ],
    });
    chunk({}, "tool_calls");
  } else {
    const data = last.role === "tool" ? JSON.parse(last.content) : null;
    const reply = data?.documents
      ? "检索到 " +
        data.documents.length +
        " 份文档。\n\n" +
        data.documents.map((b) => b.title + " — " + b.summary).join("\n")
      : data?.[0]?.text || "本地模拟模型已收到消息。";
    for (const part of reply.match(/.{1,8}|\n/gu) || []) {
      chunk({ content: part });
      await new Promise((r) => setTimeout(r, 35));
    }
    chunk({}, "stop");
  }
  res.end("data: [DONE]\n\n");
}
http
  .createServer(async (req, res) => {
    if (req.method !== "POST") {
      res.writeHead(405).end();
      return;
    }
    try {
      let body = "";
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 1048576) throw Error("Request too large");
      }
      const msg = JSON.parse(body);
      if (req.url === "/v1/chat/completions") return await chat(msg, res);
      if (!["/modern", "/legacy"].includes(req.url)) {
        res.writeHead(404).end();
        return;
      }
      if (msg.id == null) {
        res.writeHead(202).end();
        return;
      }
      let result;
      try {
        const payload = rpc(
          msg.method,
          msg.params || {},
          req.url === "/modern",
        );
        if (
          req.url === "/modern" &&
          (msg.method.endsWith("/list") || msg.method === "server/discover")
        ) {
          payload.ttlMs = 0;
          payload.cacheScope = "private";
        }
        result = { result: payload };
      } catch (e) {
        result = { error: { code: -32602, message: e.message } };
      }
      res
        .writeHead(200, { "Content-Type": "application/json" })
        .end(JSON.stringify({ jsonrpc: "2.0", id: msg.id, ...result }));
    } catch {
      if (!res.headersSent) res.writeHead(400);
      res.end();
    }
  })
  .listen(3110, "127.0.0.1", () =>
    console.log("Mock MCP and model listening on 127.0.0.1:3110"),
  );
