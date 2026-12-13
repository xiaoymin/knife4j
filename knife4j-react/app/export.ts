import type { Spec } from "./openapi";
import { buildGuide, type Translate } from "./export/guide";
import { guideMarkdown } from "./export/markdown";
import { guideHtml } from "./export/html";
import { guideWord, wordMime } from "./export/word";

function save(blob: Blob, name: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
export function downloadMarkdown(spec: Spec, t: Translate, source: string) {
  const guide = buildGuide(spec, source, t);
  save(
    new Blob([guideMarkdown(guide)], { type: "text/markdown;charset=utf-8" }),
    guide.title + ".md",
  );
}
export function downloadHtml(
  spec: Spec,
  t: Translate,
  source: string,
  locale: string,
) {
  const guide = buildGuide(spec, source, t);
  save(
    new Blob([guideHtml(guide, t, locale)], {
      type: "text/html;charset=utf-8",
    }),
    guide.title + ".html",
  );
}
export function downloadWord(spec: Spec, t: Translate, source: string) {
  const guide = buildGuide(spec, source, t);
  save(
    new Blob([new Uint8Array(guideWord(guide, t))], { type: wordMime }),
    guide.title + ".docx",
  );
}
