import { useEffect, useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import {
  ArrowUp,
  FolderOpen,
  Square,
  MessageSquare,
  Workflow,
  Braces,
  Plus,
  Wrench,
  CornerUpLeft,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { OptionSelect } from "../doc/option-select";
import { Copy } from "../doc/reference-examples";
import { api, root } from "./api";

type EventData = {
  text?: string;
  message?: string;
  id?: string;
  name?: string;
  arguments?: unknown;
  durationMs?: number;
  result?: unknown;
};
type Event = { type: string; seq: number; timestamp: string; data: EventData };
type Turn = { id: string; message: string; state: string; events: Event[] };
type Exchange = {
  index: number;
  url: string;
  httpStatus?: number;
  request: unknown;
  response?: unknown;
  sseData?: string[];
  derivedMessage?: unknown;
  usage?: unknown;
};
const format = (v: unknown) => JSON.stringify(v, null, 2);
const terminal = (s: string) => ["finished", "cancelled", "failed"].includes(s);

export function Chat({
  group,
  name,
  busyChanged,
}: {
  group: string;
  name: string;
  busyChanged: (busy: boolean) => void;
}) {
  const cache = useQueryClient();
  const t = useTranslations(),
    base = "playground/",
    store = "knife4j:mcp:" + location.pathname + ":" + group;
  const [session, setSession] = useState(""),
    [ready, setReady] = useState(false),
    [turns, setTurns] = useState<Turn[]>([]),
    [selected, select] = useState("");
  const [view, setView] = useState("chat"),
    [message, setMessage] = useState(""),
    [chosen, choose] = useState(""),
    [error, setError] = useState("");
  const [exchange, chooseExchange] = useState("0"),
    [direction, setDirection] = useState("request");
  const input = useRef<HTMLTextAreaElement>(null),
    bottom = useRef<HTMLDivElement>(null);
  const models = useQuery({
    queryKey: ["mcp-models"],
    queryFn: () =>
      api<{ id: string; name: string; selected: boolean }[]>("models"),
  });
  const model =
    chosen ||
    models.data?.find((m) => m.selected)?.id ||
    models.data?.[0]?.id ||
    "";
  const active = turns.findLast((r) => !terminal(r.state)),
    current = turns.find((r) => r.id === selected) ?? turns.at(-1);
  useEffect(() => {
    let live = true;
    async function restore() {
      try {
        const id = sessionStorage.getItem(store);
        if (!id) return;
        const result = await api<{ runs: Turn[] }>(base + "sessions/" + id);
        const list = await Promise.all(
          result.runs.map(async (r) => ({
            ...r,
            events: await api<Event[]>(base + "runs/" + r.id + "/trace"),
          })),
        );
        if (live) {
          setSession(id);
          setTurns(list);
          select(list.at(-1)?.id || "");
        }
      } catch (e) {
        if (live) {
          if (String(e).includes("404")) sessionStorage.removeItem(store);
          else setError(String(e));
        }
      } finally {
        if (live) setReady(true);
      }
    }
    void restore();
    return () => {
      live = false;
    };
  }, [store]);
  const send = useMutation({
    mutationFn: async () => {
      let id = session;
      if (!id) {
        id = (await api<{ id: string }>(base + "sessions", { groupId: group }))
          .id;
        setSession(id);
        try {
          sessionStorage.setItem(store, id);
        } catch {}
      }
      const prompt = message.trim();
      const run = await api<{ id: string }>(base + "sessions/" + id + "/runs", {
        modelId: model,
        message: prompt,
      });
      return {
        id: run.id,
        message: prompt,
        events: [],
        state: "running",
      } as Turn;
    },
    onSuccess: (r) => {
      setTurns((x) => [...x, r]);
      select(r.id);
      setMessage("");
      chooseExchange("0");
      setError("");
    },
    onError: (e) => setError(e.message),
  });
  const busy = !!active || send.isPending;
  useEffect(() => {
    busyChanged(busy);
    return () => busyChanged(false);
  }, [busy, busyChanged]);
  useEffect(() => {
    if (!active) return;
    const id = active.id,
      stream = new EventSource(root + base + "runs/" + id + "/events");
    stream.onmessage = ({ data }) => {
      const event = JSON.parse(data) as Event;
      setTurns((rows) =>
        rows.map((r) => {
          if (r.id !== id || r.events.some((e) => e.seq === event.seq))
            return r;
          const state = event.type.startsWith("run.")
            ? event.type.slice(4)
            : r.state;
          return {
            ...r,
            state: state === "started" ? "running" : state,
            events: [...r.events, event],
          };
        }),
      );
      if (event.type.startsWith("run.") && terminal(event.type.slice(4))) {
        stream.close();
        void cache.invalidateQueries({ queryKey: ["mcp-raw", id] });
      }
    };
    stream.onerror = () => {
      if (stream.readyState === EventSource.CLOSED)
        setError(t("mcp.disconnected"));
    };
    return () => stream.close();
  }, [active?.id, t]);
  useEffect(() => {
    if (view === "chat") bottom.current?.scrollIntoView({ block: "nearest" });
  }, [turns, view]);
  const raw = useQuery({
    queryKey: ["mcp-raw", current?.id],
    enabled: view === "raw" && !!current,
    queryFn: () => api<Exchange[]>(base + "runs/" + current!.id + "/raw"),
    refetchInterval: active && view === "raw" ? 1200 : false,
    staleTime: 0,
  });
  const chosenRaw = raw.data?.[Number(exchange)] ?? raw.data?.[0];
  async function action(path: string, body?: unknown, method?: string) {
    setError("");
    try {
      await api(base + path, body, method);
      return true;
    } catch (e) {
      setError(String(e));
      return false;
    }
  }
  async function reset() {
    if (session && !(await action("sessions/" + session, undefined, "DELETE")))
      return;
    sessionStorage.removeItem(store);
    setSession("");
    setTurns([]);
    select("");
    setMessage("");
    setView("chat");
  }
  const submit = () => {
    if (ready && !busy && model && message.trim()) send.mutate();
  };
  return (
    <section className="doc-canvas mcp-play">
      <header className="mcp-play-header">
        <div>
          <div className="doc-context">
            <FolderOpen />
            <span>{name}</span>
          </div>
          <h1>Playground</h1>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={busy || !turns.length}
          onClick={reset}
        >
          <Plus />
          {t("mcp.newChat")}
        </Button>
      </header>
      <div className="pane-bar px-0">
        <Tabs value={view} onValueChange={setView}>
          <TabsList variant="line" className="console-tabs">
            <TabsTrigger value="chat">
              <MessageSquare />
              Chat
            </TabsTrigger>
            <TabsTrigger value="trace">
              <Workflow />
              Trace
            </TabsTrigger>
            <TabsTrigger value="raw">
              <Braces />
              Raw
            </TabsTrigger>
          </TabsList>
        </Tabs>
        {view !== "chat" && turns.length > 0 && (
          <OptionSelect
            label="Run"
            value={current?.id || ""}
            options={turns.map((r, i) => ({
              value: r.id,
              label: "Run " + (i + 1),
            }))}
            onChange={(id) => {
              select(id);
              chooseExchange("0");
            }}
          />
        )}
      </div>
      <div className="mcp-output">
        {view === "chat" &&
          (!turns.length ? (
            <div className="mcp-welcome">
              <span className="mcp-mark">
                <Workflow />
              </span>
              <h2>{t("mcp.welcome")}</h2>
              <p>{t("mcp.chatIntro")}</p>
              <Button
                variant="outline"
                onClick={() => {
                  setMessage(t("mcp.example"));
                  input.current?.focus();
                }}
              >
                {t("mcp.example")}
                <CornerUpLeft />
              </Button>
            </div>
          ) : (
            turns.map((r) => {
              const final = r.events.findLast(
                (e) => e.type === "message.finished",
              );
              const text =
                final?.data.text ??
                r.events
                  .filter((e) => e.type === "message.delta")
                  .map((e) => e.data.text)
                  .join("");
              return (
                <article key={r.id} className="mcp-turn">
                  <div className="mcp-user">{r.message}</div>
                  {r.events
                    .filter(
                      (e) =>
                        e.type === "tool.finished" ||
                        e.type === "tool.approval.required",
                    )
                    .map((e) => (
                      <details
                        key={e.seq}
                        className="mcp-tool"
                        open={
                          e.type === "tool.approval.required" &&
                          !terminal(r.state) &&
                          !r.events.some(
                            (n) =>
                              n.type === "tool.started" &&
                              n.data.id === e.data.id,
                          )
                        }
                      >
                        <summary>
                          <Wrench size={14} />
                          {e.data.name} ·{" "}
                          {e.type === "tool.finished"
                            ? t("mcp.result")
                            : t("mcp.approval")}
                        </summary>
                        <pre>{format(e.data)}</pre>
                        {e.type === "tool.approval.required" &&
                          !terminal(r.state) &&
                          !r.events.some(
                            (n) =>
                              n.type === "tool.started" &&
                              n.data.id === e.data.id,
                          ) && (
                            <div className="flex gap-2">
                              {[true, false].map((allow) => (
                                <Button
                                  key={String(allow)}
                                  size="sm"
                                  variant={allow ? "default" : "outline"}
                                  onClick={() =>
                                    action("runs/" + r.id + "/approval", {
                                      callId: e.data.id,
                                      allow,
                                    })
                                  }
                                >
                                  {t(allow ? "mcp.confirm" : "mcp.reject")}
                                </Button>
                              ))}
                            </div>
                          )}
                      </details>
                    ))}
                  <p className="whitespace-pre-wrap">
                    {text || (!terminal(r.state) ? t("mcp.running") : "")}
                  </p>
                  {["failed", "cancelled"].includes(r.state) && (
                    <p role="status">
                      {t("mcp." + r.state)} · {r.events.at(-1)?.data.message}
                    </p>
                  )}
                </article>
              );
            })
          ))}
        {view === "trace" &&
          (current ? (
            current.events
              .filter((e) => e.type !== "message.delta")
              .map((e) => (
                <details key={e.seq} className="mcp-trace">
                  <summary>
                    <span>{e.seq}</span>
                    <strong>{e.type}</strong>
                    <time>{new Date(e.timestamp).toLocaleTimeString()}</time>
                  </summary>
                  <pre>{format(e)}</pre>
                </details>
              ))
          ) : (
            <p className="mcp-empty">{t("mcp.noRun")}</p>
          ))}
        {view === "raw" &&
          (chosenRaw ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <OptionSelect
                  label="Model request"
                  value={exchange}
                  options={(raw.data || []).map((r, i) => ({
                    value: String(i),
                    label: "#" + r.index,
                  }))}
                  onChange={chooseExchange}
                />
                <OptionSelect
                  label="Raw"
                  value={direction}
                  options={["request", "response", "derivedMessage"]}
                  onChange={setDirection}
                />
                <Copy
                  text={
                    format(
                      direction === "request"
                        ? chosenRaw.request
                        : direction === "response"
                          ? (chosenRaw.response ?? chosenRaw.sseData)
                          : chosenRaw.derivedMessage,
                    ) ?? ""
                  }
                />
              </div>
              <p className="my-2 text-xs text-muted-foreground">
                {chosenRaw.httpStatus} · {chosenRaw.url} · {t("mcp.redaction")}
              </p>
              <pre>
                {format(
                  direction === "request"
                    ? chosenRaw.request
                    : direction === "response"
                      ? (chosenRaw.response ?? chosenRaw.sseData)
                      : chosenRaw.derivedMessage,
                )}
              </pre>
            </>
          ) : (
            <p className="mcp-empty">{raw.error?.message || t("mcp.noRaw")}</p>
          ))}
        <div ref={bottom} />
      </div>
      {(error || models.error) && (
        <p role="alert" className="px-5 text-sm text-destructive">
          {error || models.error?.message}
        </p>
      )}
      {view === "chat" && (
        <form
          className="mcp-composer"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <Textarea
            ref={input}
            value={message}
            rows={2}
            placeholder={t("mcp.message")}
            aria-label={t("mcp.message")}
            onChange={(e) => setMessage(e.target.value)}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault();
                submit();
              }
            }}
          />
          <div className="flex items-center justify-between gap-2">
            <fieldset disabled={busy}>
              <OptionSelect
                label={t("mcp.model")}
                value={model}
                options={(models.data ?? []).map((m) => ({
                  value: m.id,
                  label: m.name,
                }))}
                onChange={choose}
              />
            </fieldset>
            {busy ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!active}
                onClick={() =>
                  active && action("runs/" + active.id + "/stop", {})
                }
              >
                <Square />
                {t("mcp.stop")}
              </Button>
            ) : (
              <Button
                type="submit"
                size="sm"
                disabled={!ready || !model || !message.trim()}
              >
                <ArrowUp />
                {t("send")}
              </Button>
            )}
          </div>
        </form>
      )}
    </section>
  );
}
