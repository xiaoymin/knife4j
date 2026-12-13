import { navigateFragment, useLocationHash } from "../doc/document-route";
import { kinds, type Entry } from "./api";

export function useMcpRoute() {
  const params = new URLSearchParams(useLocationHash().slice(1));
  const kind = kinds.find((value) => value === params.get("kind"));
  const server = params.get("server");
  const name = params.get("name");
  return {
    group: params.get("group"),
    kind,
    key:
      kind && server && name ? JSON.stringify([kind, server, name]) : undefined,
    invalid: params.has("kind") && !(kind && server && name),
  };
}

export function navigateMcp(group: string, entry?: Entry) {
  const params = new URLSearchParams({ group });
  if (entry) {
    params.set("kind", entry.kind);
    params.set("server", entry.server);
    params.set(
      "name",
      entry.item.uriTemplate ?? entry.item.uri ?? entry.item.name,
    );
  }
  navigateFragment(params);
}
