import { openDB, type DBSchema } from "idb";

export type HeaderPairs = [string, string][];
export type Exchange = {
  scope: string;
  started: number;
  elapsed: number;
  headersAt?: number;
  method: string;
  url: string;
  responseUrl?: string;
  status: number;
  statusText: string;
  requestHeaders: HeaderPairs;
  requestBody: string;
  headers: HeaderPairs;
  payload: Blob;
  error?: string;
};
type Summary = Pick<
  Exchange,
  "scope" | "started" | "elapsed" | "method" | "url" | "status" | "statusText"
>;
interface HistoryDatabase extends DBSchema {
  entries: { key: number; value: Summary; indexes: { scope: string } };
  details: { key: number; value: Exchange };
}
function connect() {
  return openDB<HistoryDatabase>("knife4j-debug-history", 1, {
    upgrade(db) {
      db.createObjectStore("entries", { autoIncrement: true }).createIndex(
        "scope",
        "scope",
      );
      db.createObjectStore("details");
    },
  });
}
const sensitive = /authorization|cookie|token|api[-_]?key|secret|password/i;
function scrubUrl(url: string) {
  try {
    const target = new URL(url);
    target.username = "";
    target.password = "";
    for (const key of Array.from(target.searchParams.keys()))
      if (sensitive.test(key)) target.searchParams.set(key, "••••");
    return target.href;
  } catch {
    return url;
  }
}
function scrubHeaders(headers: HeaderPairs): HeaderPairs {
  return headers.map(([key, value]) => [
    key,
    sensitive.test(key) ? "••••" : value,
  ]);
}
export async function saveExchange(record: Exchange) {
  const db = await connect();
  try {
    const { scope, started, elapsed, method, status, statusText } = record;
    const url = scrubUrl(record.url);
    const tx = db.transaction(["entries", "details"], "readwrite");
    const id = await tx
      .objectStore("entries")
      .add({ scope, started, elapsed, method, url, status, statusText });
    await tx
      .objectStore("details")
      .put(
        {
          ...record,
          url,
          responseUrl: record.responseUrl && scrubUrl(record.responseUrl),
          requestHeaders: scrubHeaders(record.requestHeaders),
          headers: scrubHeaders(record.headers),
        },
        id,
      );
    await tx.done;
  } finally {
    db.close();
  }
}
export async function listHistory(scope: string) {
  const db = await connect();
  try {
    const index = db.transaction("entries").store.index("scope");
    const [records, keys] = await Promise.all([
      index.getAll(scope),
      index.getAllKeys(scope),
    ]);
    return records
      .map((item, i) => ({ ...item, id: keys[i] }))
      .sort((a, b) => b.started - a.started || b.id - a.id);
  } finally {
    db.close();
  }
}
export async function readHistory(id: number) {
  const db = await connect();
  try {
    return await db.get("details", id);
  } finally {
    db.close();
  }
}
export async function clearHistory(scope: string) {
  const db = await connect();
  try {
    const tx = db.transaction(["entries", "details"], "readwrite");
    const entries = tx.objectStore("entries"),
      details = tx.objectStore("details");
    const keys = await entries.index("scope").getAllKeys(scope);
    await Promise.all(
      keys.flatMap((id) => [entries.delete(id), details.delete(id)]),
    );
    await tx.done;
  } finally {
    db.close();
  }
}
