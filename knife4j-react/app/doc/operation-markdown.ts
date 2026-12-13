import type { Entry, Spec } from "../openapi";
import { endpointGuide, type Translate } from "../export/guide";
import { endpointMarkdown } from "../export/markdown";

export function operationMarkdown(
  entry: Entry,
  spec: Spec,
  source: string,
  server: string,
  t: Translate,
) {
  return endpointMarkdown(
    endpointGuide(entry, spec, source, server, t),
    1,
    [spec.info.title, spec.info.version].filter(Boolean).join(" · "),
  );
}
