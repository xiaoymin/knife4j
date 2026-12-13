import { useSyncExternalStore } from "react";

function subscribe(notify: () => void) {
  window.addEventListener("hashchange", notify);
  window.addEventListener("popstate", notify);
  return () => {
    window.removeEventListener("hashchange", notify);
    window.removeEventListener("popstate", notify);
  };
}
const snapshot = () => window.location.hash;
export function useLocationHash() {
  return useSyncExternalStore(subscribe, snapshot, () => "");
}
export function useDocumentRoute() {
  const hash = useLocationHash();
  const params = new URLSearchParams(hash.slice(1));
  const method = params.get("method");
  const path = params.get("path");
  return {
    hash,
    group: params.get("group"),
    tab: method && path ? method.toLowerCase() + path : params.get("view"),
  };
}

// Fragments keep /doc.html usable in a WebJar, including under a servlet context.
export function navigateDocument(group: string, tab?: string, replace = false) {
  const params = new URLSearchParams({ group });
  if (tab) {
    const slash = tab.indexOf("/");
    if (slash < 0) params.set("view", tab);
    else {
      params.set("method", tab.slice(0, slash).toUpperCase());
      params.set("path", tab.slice(slash));
    }
  }
  navigateFragment(params, replace);
}

export function navigateFragment(params: URLSearchParams, replace = false) {
  const hash = "#" + params.toString();
  if (hash === location.hash) return;
  // Pass fresh state for both forms so Next also updates its canonical URL.
  if (replace) history.replaceState(null, "", hash);
  else history.pushState(null, "", hash);
  window.dispatchEvent(new Event("hashchange"));
}
