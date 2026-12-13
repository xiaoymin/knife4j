import { strToU8, zipSync } from "fflate";
import type { Block, Guide, Translate } from "./guide";

const ns = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const rel =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const mime = "application/vnd.openxmlformats-officedocument.wordprocessingml";
export const wordMime = mime + ".document";
function xml(value: string) {
  // XML 1.0 disallows control characters, which may occur in example payloads.
  return value
    .replace(
      /[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu,
      "",
    )
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
function run(value: string, properties = "") {
  return (
    "<w:r>" +
    (properties ? "<w:rPr>" + properties + "</w:rPr>" : "") +
    value
      .split(/\r\n?|\n/)
      .map((s) => '<w:t xml:space="preserve">' + xml(s) + "</w:t>")
      .join("<w:br/>") +
    "</w:r>"
  );
}
function paragraph(content: string, style = "Normal", properties = "") {
  return `<w:p><w:pPr><w:pStyle w:val="${style}"/>${properties}</w:pPr>${content}</w:p>`;
}
const style = (id: string, name: string, props: string, chars: string) =>
  `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr>${props}</w:pPr><w:rPr>${chars}</w:rPr></w:style>`;
const headingSizes = [32, 29, 26, 24, 22];
const styles = `<w:styles xmlns:w="${ns}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="宋体"/><w:sz w:val="24"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:pPr><w:widowControl/><w:spacing w:after="100" w:line="264" w:lineRule="auto"/></w:pPr></w:style>
${style("Title", "Title", '<w:keepNext/><w:spacing w:after="150"/>', '<w:b/><w:sz w:val="38"/>')}
${style("ContentsTitle", "Contents Title", '<w:keepNext/><w:spacing w:before="200" w:after="120"/>', '<w:b/><w:sz w:val="30"/>')}
${headingSizes.map((size, i) => style("Heading" + (i + 1), "heading " + (i + 1), `<w:keepNext/><w:keepLines/><w:spacing w:before="200" w:after="90"/><w:outlineLvl w:val="${i}"/>`, `<w:b/><w:sz w:val="${size}"/>`)).join("")}
${style("Sample", "Code sample", '<w:shd w:fill="F3F5F7"/><w:spacing w:after="0"/><w:ind w:left="110" w:right="110"/>', '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/><w:sz w:val="20"/>')}
${style("Field", "Parameter", '<w:spacing w:before="80" w:after="30"/>', "")}
${style("Detail", "Field detail", '<w:spacing w:after="30"/>', '<w:sz w:val="22"/>')}</w:styles>`;
function block(b: Block): string {
  switch (b.kind) {
    case "heading":
      return paragraph(run(b.text), "Heading" + (2 + b.level));
    case "text":
      return paragraph(run(b.text));
    case "code":
      return b.text
        .split(/\r?\n/)
        .map((line) => paragraph(run(line), "Sample"))
        .join("");
    case "fields":
      return b.rows
        .map((r) => {
          const indent = `<w:ind w:left="${Math.min(r.depth, 8) * 180}"/>`;
          const notes = [r.description, ...r.notes].filter(Boolean);
          return (
            paragraph(
              run(r.name, "<w:b/>") +
                run(
                  "   " + [r.type, r.status].filter(Boolean).join(" · "),
                  '<w:color w:val="485769"/><w:sz w:val="20"/>',
                ),
              "Field",
              (notes.length ? "<w:keepNext/>" : "") + indent,
            ) + notes.map((s) => paragraph(run(s), "Detail", indent)).join("")
          );
        })
        .join("");
  }
}
function relationships(entries: [string, string, string][]) {
  return (
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    entries
      .map(
        ([id, type, target]) =>
          `<Relationship Id="${id}" Type="${rel}/${type}" Target="${target}"/>`,
      )
      .join("") +
    "</Relationships>"
  );
}
export function guideWord(guide: Guide, t: Translate) {
  const body = [paragraph(run(guide.title), "Title")];
  if (guide.version) body.push(paragraph(run(guide.version)));
  if (guide.description) body.push(paragraph(run(guide.description)));
  let bookmarkId = 0;
  function heading(title: string, anchor: string, level: number) {
    const id = ++bookmarkId;
    return paragraph(
      `<w:bookmarkStart w:id="${id}" w:name="${anchor}"/>` +
        run(title) +
        `<w:bookmarkEnd w:id="${id}"/>`,
      "Heading" + level,
    );
  }
  if (guide.groups.length) {
    body.push(paragraph(run(t("endpoints")), "ContentsTitle"));
    // Cache real linked entries so the directory works before Word updates its TOC field.
    const toc = guide.groups.flatMap((g) => [
      { id: g.id, title: g.title, group: true },
      ...g.endpoints.map((e) => ({ id: e.id, title: e.title, group: false })),
    ]);
    toc.forEach((e, i) => {
      const start =
        i === 0
          ? '<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> TOC \\o "1-2" \\h \\n </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>'
          : "";
      const link = `<w:hyperlink w:anchor="${e.id}">${run(e.title, e.group ? "<w:b/>" : '<w:color w:val="244C79"/>')}</w:hyperlink>`;
      const end =
        i === toc.length - 1
          ? '<w:r><w:fldChar w:fldCharType="end"/></w:r>'
          : "";
      body.push(
        paragraph(
          start + link + end,
          "Normal",
          (e.group ? "<w:keepNext/>" : "") +
            `<w:spacing w:after="32"/><w:ind w:left="${e.group ? 0 : 240}"/>`,
        ),
      );
    });
  }
  for (const g of guide.groups) {
    body.push(heading(g.title, g.id, 1));
    for (const e of g.endpoints) {
      body.push(heading(e.title, e.id, 2), paragraph(run(e.route), "Sample"));
      if (e.description) body.push(paragraph(run(e.description)));
      for (const b of e.blocks) body.push(block(b));
    }
  }
  const document = `<w:document xmlns:w="${ns}" xmlns:r="${rel}"><w:body>${body.join("")}<w:sectPr><w:footerReference w:type="default" r:id="footer"/><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const footer = `<w:ftr xmlns:w="${ns}">${paragraph('<w:fldSimple w:instr="PAGE">' + run("1") + "</w:fldSimple>", "Normal", '<w:jc w:val="center"/>')}</w:ftr>`;
  return zipSync(
    {
      "[Content_Types].xml": strToU8(
        `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${mime}.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${mime}.styles+xml"/><Override PartName="/word/footer1.xml" ContentType="${mime}.footer+xml"/></Types>`,
      ),
      "_rels/.rels": strToU8(
        relationships([["main", "officeDocument", "word/document.xml"]]),
      ),
      "word/_rels/document.xml.rels": strToU8(
        relationships([
          ["styles", "styles", "styles.xml"],
          ["footer", "footer", "footer1.xml"],
        ]),
      ),
      "word/document.xml": strToU8(document),
      "word/styles.xml": strToU8(styles),
      "word/footer1.xml": strToU8(footer),
    },
    { level: 3 },
  );
}
