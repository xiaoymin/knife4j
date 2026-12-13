import { useEffect, useState } from "react";
import { z } from "zod";

export const sharedParameterSchema = z.object({
  location: z.enum(["header", "query"]),
  name: z.string().trim().min(1),
  value: z.string(),
});
export type SharedParameter = z.infer<typeof sharedParameterSchema>;
const parameters = z.array(sharedParameterSchema);

function storageKey() {
  return (
    "knife4j:global-parameters:" +
    window.location.pathname.replace(/\/doc(?:\.html)?\/?$/, "/")
  );
}

export function useSharedParameters() {
  const [shared, setShared] = useState<SharedParameter[]>([]);
  useEffect(() => {
    const key = storageKey();
    function restore() {
      try {
        const raw = localStorage.getItem(key);
        const result = parameters.safeParse(raw ? JSON.parse(raw) : []);
        setShared(result.success ? result.data : []);
      } catch {
        // Browsers may block storage or retain malformed data.
      }
    }
    function onStorage(event: StorageEvent) {
      if (
        (event.key === key || event.key === null) &&
        event.storageArea === localStorage
      )
        restore();
    }
    restore();
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  function save(rows: SharedParameter[]) {
    setShared(rows);
    try {
      if (rows.length) localStorage.setItem(storageKey(), JSON.stringify(rows));
      else localStorage.removeItem(storageKey());
      return true;
    } catch {
      return false;
    }
  }
  return { shared, save };
}
