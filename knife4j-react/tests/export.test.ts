import assert from "node:assert/strict";
import { test } from "node:test";
import { strFromU8, unzipSync } from "fflate";
import { guideHtml } from "../app/export/html";
import { guideMarkdown } from "../app/export/markdown";
import { guideWord } from "../app/export/word";
import { buildGuide } from "../app/export/guide";
import { operationMarkdown } from "../app/doc/operation-markdown";
import { operations, type Spec } from "../app/openapi";

test("copy and all export formats describe resolved fields and every response", () => {
  Object.assign(globalThis, {
    window: globalThis,
    location: new URL("http://localhost/"),
  });
  const t = (key: string, values?: Record<string, string>) =>
    values?.name || key;
  const schema = {
    type: "object",
    required: ["items"],
    properties: {
      items: {
        type: "array",
        minItems: 1,
        items: {
          type: "object",
          properties: {
            title: {
              type: "string",
              description: "Record title",
              minLength: 2,
              default: "My title",
            },
            id: { type: "integer", readOnly: true },
            password: { type: "string", writeOnly: true },
          },
        },
      },
    },
  };
  const content = { "application/json": { schema } };
  const spec: Spec = {
    openapi: "3.1.0",
    info: { title: "<script>alert(1)</script>", version: "1" },
    paths: {
      "/entries": {
        post: {
          tags: ["Catalog", "Reports"],
          summary: "Add entries",
          requestBody: { content },
          responses: {
            "201": { description: "Stored", content },
            "400": {
              description: "Invalid input",
              headers: { "X-Reason": { schema: { type: "string" } } },
              content: { "text/plain": { example: "invalid" } },
            },
            "204": { description: "No body" },
          },
        },
      },
      "/lookup": {
        get: {
          summary: "Lookup only",
          responses: { "200": { description: "OK" } },
        },
      },
    },
  };
  const guide = buildGuide(spec, location.href, t);
  const md = guideMarkdown(guide),
    html = guideHtml(guide, t, "en"),
    single = operationMarkdown(
      operations(spec)[0],
      spec,
      location.href,
      "/",
      t,
    );
  const files = unzipSync(guideWord(guide, t)),
    word = strFromU8(files["word/document.xml"]);
  for (const out of [md, html, single, word]) {
    for (const label of [
      "Record title",
      "My title",
      "minLength",
      "Stored",
      "Invalid input",
      "X-Reason",
      "emptyBody",
      "--url",
    ])
      assert.ok(out.includes(label), label);
    assert.doesNotMatch(out, /"properties"\s*:|"schema"\s*:/);
  }
  assert.equal(md.match(/^### Add entries$/gm)?.length, 1);
  assert.match(single, /^# Add entries\n/);
  assert.doesNotMatch(single, /Lookup only/);
  const request = single.split("## responses")[0],
    responses = single.split("## responses")[1].split("## usageExamples")[0];
  assert.match(request, /password/);
  assert.doesNotMatch(request, /\bid\b/);
  assert.match(responses, /\bid\b/);
  assert.doesNotMatch(responses, /password/);
  assert.doesNotMatch(html, /<(?:script|link|img)\b/i);
  for (const hit of html.matchAll(/href="#([^"]+)"/g))
    assert.ok(html.includes('id="' + hit[1] + '"'));
  for (const hit of word.matchAll(/w:anchor="([^"]+)"/g))
    assert.ok(word.includes('w:name="' + hit[1] + '"'));
  assert.match(word, / TOC /);
  assert.match(strFromU8(files["word/styles.xml"]), /w:outlineLvl/);
});
