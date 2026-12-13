import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";

// Relative assets keep the same export usable beneath a servlet context or proxy prefix.
await rm("dist", { recursive: true, force: true });
await mkdir("dist/webjars/knife4j/5", { recursive: true });
await cp("out/_next/static", "dist/webjars/knife4j/5/_next/static", {
  recursive: true,
});
await mkdir("dist-mcp", { recursive: true });
for (const [page, directory] of [
  ["doc", "dist"],
  ["doc-mcp", "dist-mcp"],
]) {
  const html = await readFile(`out/${page}.html`, "utf8");
  await writeFile(
    `${directory}/${page}.html`,
    html.replace(/(?<!\.)\/webjars\/knife4j\/5\//g, "./webjars/knife4j/5/"),
  );
}
