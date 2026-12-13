import type { Block, Guide, Translate } from "./guide";

const style = `
*{box-sizing:border-box}html{scroll-padding-top:1.5rem}body{margin:0;color:#202936;background:#fff;font:15px/1.65 system-ui,-apple-system,"Segoe UI",sans-serif;overflow-wrap:anywhere}a{color:#234c85}nav{background:#f7f8fa;padding:28px 22px;border-right:1px solid #dce1e7}nav strong{font-size:17px}nav ul{list-style:none;padding:0;margin:8px 0 18px}nav li{margin:3px 0}nav a{text-decoration:none}nav a:hover,nav a:focus-visible{text-decoration:underline}nav li ul{padding-left:12px;border-left:1px solid #d4dae3}main{min-width:0;max-width:1000px;padding:36px clamp(20px,4vw,64px) 80px}h1,h2,h3,h4,h5,h6{line-height:1.35;color:#18263b;margin:1.3em 0 .55em}h1{font-size:2rem;margin-top:0}h2{font-size:1.55rem;border-bottom:1px solid #dce1e7;padding-bottom:8px}h3{font-size:1.3rem}h4{font-size:1.1rem}h5,h6{font-size:.95rem}article{padding-bottom:24px;border-bottom:1px solid #e1e5ec}p{white-space:pre-wrap;margin:.4em 0 .75em}small,.note{color:#47566b}pre,.route{background:#f4f6f8;border-radius:6px;padding:10px 14px}pre{white-space:pre-wrap;overflow-wrap:anywhere;margin:8px 0 18px}code{font: .91em/1.55 ui-monospace,Menlo,Consolas,monospace}dl{margin:.4em 0 1em}.field{padding:7px 0 7px min(calc(var(--depth) * 16px),18%);border-bottom:1px solid #e6e9ed}.field dt{font-weight:600}.field dt small{font-weight:400;margin-left:10px}.field dd{margin:2px 0;white-space:pre-wrap}.note{font-size:.87em}
@media(min-width:850px){body{display:grid;grid-template-columns:minmax(225px,285px) minmax(0,1fr)}nav{position:sticky;top:0;height:100vh;overflow:auto}}
@media print{body{display:block;font-size:10.5pt}nav{position:static;background:white;border:0;break-after:page}main{max-width:none;padding:0}h1,h2,h3,h4,h5,h6,dt{break-after:avoid}pre{white-space:pre-wrap}.field{break-inside:avoid}a{color:inherit}}
`;
export function escapeMarkup(s: string) {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
const esc = escapeMarkup;
function block(b: Block): string {
  switch (b.kind) {
    case "heading": {
      const n = b.level + 3;
      return `<h${n}>${esc(b.text)}</h${n}>`;
    }
    case "code":
      return "<pre><code>" + esc(b.text) + "</code></pre>";
    case "text":
      return "<p>" + esc(b.text) + "</p>";
    case "fields":
      return (
        "<dl>" +
        b.rows
          .map(
            (r) =>
              `<div class="field" style="--depth:${r.depth}"><dt><code>${esc(r.name)}</code><small>${esc([r.type, r.status].filter(Boolean).join(" · "))}</small></dt>${r.description ? "<dd>" + esc(r.description) + "</dd>" : ""}${r.notes.map((n) => '<dd class="note">' + esc(n) + "</dd>").join("")}</div>`,
          )
          .join("") +
        "</dl>"
      );
  }
}
export function guideHtml(guide: Guide, t: Translate, locale: string) {
  const nav = guide.groups
    .map(
      (g) =>
        `<li><a href="#${g.id}">${esc(g.title)}</a><ul>${g.endpoints.map((e) => `<li><a href="#${e.id}">${esc(e.title)}</a></li>`).join("")}</ul></li>`,
    )
    .join("");
  const groups = guide.groups
    .map(
      (g) =>
        `<section id="${g.id}"><h2>${esc(g.title)}</h2>${g.endpoints.map((e) => `<article id="${e.id}"><h3>${esc(e.title)}</h3><p class="route"><code>${esc(e.route)}</code></p>${e.description ? "<p>" + esc(e.description) + "</p>" : ""}${e.blocks.map(block).join("\n")}</article>`).join("\n")}</section>`,
    )
    .join("\n");
  return `<!doctype html><html lang="${esc(locale)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><title>${esc(guide.title)}</title><style>${style}</style></head><body><nav aria-label="${esc(t("endpoints"))}"><strong>${esc(t("endpoints"))}</strong><ul>${nav}</ul></nav><main><h1>${esc(guide.title)}</h1><p>${esc(guide.version)}</p><p>${esc(guide.description)}</p>${groups}</main></body></html>`;
}
