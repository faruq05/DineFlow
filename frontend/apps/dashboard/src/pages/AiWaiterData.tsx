import { tr } from "@dineflow/i18n";
/** The AI Waiter's test chat, guest conversations and usage numbers. */
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Badge, Button, Card, Segmented, cx } from "@dineflow/ui";
import { api } from "../api";
import { Empty, Panel, Stat, Stats, clock, useAction } from "../kit";

const BASE = "/dashboard/assistant";

/** Like useLoad, for answers that are not wrapped in `data`. `again` re-reads when it changes. */
export function useGet<T>(path: string, again?: unknown) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(() => api<T>(path).then((r) => { setData(r); setError(null); }, (e: Error) => setError(e.message)), [path]);
  useEffect(() => { void reload(); }, [reload, again]);
  return { data, error, reload };
}

const Problem = ({ text }: { text: string }) => <Card className="p-5 text-sm"><p role="alert">{text}</p></Card>;

// ---- playground ----

interface ToolCall { name: string; ok: boolean; args?: string; result?: string }
interface TestMessage {
  id: number; role: "guest" | "assistant"; text: string; cards: { id: string; name: string }[];
  action: { id: string; summary: string } | null;
  events: null | { tools?: ToolCall[]; removed?: string[]; language?: string; raw_text?: string; latency_ms?: number; context?: unknown;
    model?: { provider?: string; model?: string; inputTokens?: number; outputTokens?: number } };
}
interface TestState { id: string; messages: TestMessage[]; memory: Record<string, unknown> | null; summary: string | null; test_cart: { name: string; qty: number }[] }

export function Playground({ dirty, saveDraft }: { dirty: boolean; saveDraft: () => Promise<boolean> }) {
  const [state, setState] = useState<TestState | null>(null);
  const [draft, setDraft] = useState("");
  const [using, setUsing] = useState<"draft" | "published">("draft");
  const [picked, setPicked] = useState<number | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [sending, setSending] = useState<string | null>(null);
  const { run, busy } = useAction();

  const start = () => run(async () => { setPicked(null); setFailure(null); setState(await api<TestState>(`${BASE}/playground/conversations`, { method: "POST" })); });

  async function send(e: FormEvent) {
    e.preventDefault();
    const message = draft.trim();
    if (!message || busy) return;
    await run(async () => {
      setFailure(null);
      if (dirty && using === "draft" && !(await saveDraft())) return;
      const chat = state ?? (await api<TestState>(`${BASE}/playground/conversations`, { method: "POST" }));
      setState(chat);
      setSending(message);
      try {
        setState(await api<TestState>(`${BASE}/playground/conversations/${chat.id}/messages`, { method: "POST", body: { message, config: using } }));
        setDraft("");
        setPicked(null);
      } catch (error) {
        setFailure((error as Error).message);
      } finally {
        setSending(null);
      }
    });
  }
  const decide = (action: string, decision: "confirm" | "cancel") => run(async () => {
    setState(await api<TestState>(`${BASE}/playground/conversations/${state!.id}/actions/${action}`, { method: "POST", body: { decision } }));
  });

  const answers = state?.messages.filter((m) => m.role === "assistant" && m.events?.context) ?? [];
  const inspected = answers.find((m) => m.id === picked) ?? answers[answers.length - 1];
  const events = inspected?.events;

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_24rem] xl:items-start">
      <Panel title="Test chat" action={<Button size="sm" variant="outline" onClick={() => void start()} disabled={busy}>{tr("New chat")}</Button>}>
        <div className="grid gap-3 text-sm">
          <p className="rounded-md bg-low p-2 text-xs">{tr("Real model, test cart. Nothing here reaches a table, your kitchen or your sales.")}</p>
          <Segmented label={tr("Settings to test")} value={using} onChange={setUsing}
            options={[{ value: "draft", label: tr("My draft") }, { value: "published", label: tr("Live settings") }]} />
          <ol className="grid max-h-[28rem] gap-2 overflow-y-auto" aria-live="polite">
            {!state?.messages.length && !sending && <li className="p-4 text-center text-muted">{tr("Type what a guest would say. Try “I don't like beef”, then “what do you recommend?”")}</li>}
            {state?.messages.map((m) => (
              <li key={m.id} className={cx("max-w-[85%]", m.role === "guest" ? "justify-self-end" : "justify-self-start")}>
                <p className={cx("rounded-lg px-3 py-2", m.role === "guest" ? "bg-primary text-primary-fg" : "bg-low")}>{m.text}</p>
                {m.cards.length > 0 && <p className="mt-1 text-xs text-muted">{tr("Dish cards:")}{" "}{m.cards.map((c) => c.name).join(", ")}</p>}
                {m.action && (
                  <div className="mt-1 flex gap-2">
                    <Button size="sm" disabled={busy} onClick={() => void decide(m.action!.id, "confirm")}>{tr("Confirm")}</Button>
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => void decide(m.action!.id, "cancel")}>{tr("Cancel")}</Button>
                  </div>
                )}
                {m.role === "assistant" && m.events?.context != null && (
                  <button type="button" className="mt-1 cursor-pointer text-xs text-primary underline" aria-pressed={inspected?.id === m.id} onClick={() => setPicked(m.id)}>{tr("Inspect")}</button>
                )}
              </li>
            ))}
            {sending && <><li className="max-w-[85%] justify-self-end rounded-lg bg-primary px-3 py-2 text-primary-fg">{sending}</li><li className="text-muted">{tr("Thinking")}…</li></>}
          </ol>
          {failure && <p role="alert" className="text-danger">{failure}</p>}
          <form onSubmit={(e) => void send(e)} className="flex gap-2">
            <input value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={1000} aria-label={tr("Test message")} placeholder={tr("Say something as a guest")}
              className="h-11 min-w-0 flex-1 rounded-full border border-line bg-surface px-4 focus:border-primary" />
            <Button type="submit" disabled={!draft.trim() || busy}>{tr("Send")}</Button>
          </form>
        </div>
      </Panel>

      <div className="grid gap-4">
        <Panel title="Test cart">
          {state?.test_cart.length ? <ul className="grid gap-1 text-sm">{state.test_cart.map((l, i) => <li key={i}>{l.qty} × {l.name}</li>)}</ul> : <p className="text-sm text-muted">{tr("Empty")}</p>}
        </Panel>
        <Panel title="Memory">
          {state?.memory ? <Json value={state.memory} /> : <p className="text-sm text-muted">{tr("Nothing remembered yet.")}</p>}
          {state?.summary && <p className="mt-2 text-xs"><span className="font-semibold">{tr("Summary:")}</span>{" "}{state.summary}</p>}
        </Panel>
        <Panel title="Selected reply">
          {!events ? <p className="text-sm text-muted">{tr("Send a message to see what the model was given and what it did.")}</p> : (
            <div className="grid gap-3 text-xs">
              <p>{events.model?.provider} / {events.model?.model} · {events.latency_ms} ms · {tr("{0} tokens in, {1} out", events.model?.inputTokens ?? 0, events.model?.outputTokens ?? 0)} · {events.language}</p>
              <div>
                <h3 className="mb-1 font-semibold">{tr("Tool calls")}</h3>
                {!events.tools?.length ? <p className="text-muted">{tr("None")}</p> : events.tools.map((t, i) => (
                  <details key={i} className="rounded-md bg-low p-2">
                    <summary className="cursor-pointer">{t.name}{" "}<Badge tone={t.ok ? "success" : "danger"}>{t.ok ? tr("ok") : tr("refused")}</Badge></summary>
                    <pre className="mt-1 overflow-x-auto whitespace-pre-wrap break-all">{t.args}{"\n→ "}{t.result}</pre>
                  </details>
                ))}
              </div>
              {!!events.removed?.length && (
                <div>
                  <h3 className="mb-1 font-semibold">{tr("Removed by safety checks")}</h3>
                  <ul className="list-disc pl-4">{events.removed.map((r, i) => <li key={i}>{r}</li>)}</ul>
                </div>
              )}
              <details>
                <summary className="cursor-pointer font-semibold">{tr("What the model was given")}</summary>
                <Json value={events.context} />
              </details>
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}

const Json = ({ value }: { value: unknown }) => <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-md bg-low p-2 text-xs">{JSON.stringify(value, null, 2)}</pre>;

// ---- guest conversations ----

interface Row { id: string; table: string | null; messages: number; started_at: string | null; last_active_at: string | null }
interface Line { role: string; text: string; created_at: string | null; action: string | null; checks: string[]; tools: ToolCall[] }
const when = (iso: string | null) => (iso ? `${new Date(iso).toLocaleDateString()} ${clock(iso)}` : "");

export function Conversations() {
  const { data, error, reload } = useGet<{ retention_days: number; data: Row[] }>(`${BASE}/conversations`);
  const [open, setOpen] = useState<{ id: string; lines: Line[] } | null>(null);
  const [asking, setAsking] = useState(false);
  const { run, busy } = useAction();

  const view = (id: string) => run(async () => { setAsking(false); setOpen({ id, lines: (await api<{ data: Line[] }>(`${BASE}/conversations/${id}`)).data }); });
  const remove = (id: string) => run(async () => {
    await api(`${BASE}/conversations/${id}`, { method: "DELETE" });
    setOpen(null);
    await reload();
  }, "Conversation deleted");

  if (error) return <Problem text={error} />;
  if (!data) return <Card className="p-5 text-sm">{tr("One moment…")}</Card>;
  if (!data.data.length) return <Empty icon="clock">{tr("No guest conversations yet.")}</Empty>;
  return (
    <div className="grid gap-4 lg:grid-cols-[20rem_minmax(0,1fr)] lg:items-start">
      <Panel title="Guest conversations">
        <p className="mb-3 text-xs text-muted">{tr("No names or phone numbers. Opening or deleting one is logged. Deleted automatically after {0} days.", data.retention_days)}</p>
        <ul className="grid max-h-[32rem] gap-1 overflow-y-auto">
          {data.data.map((c) => (
            <li key={c.id}>
              <button type="button" aria-pressed={open?.id === c.id} onClick={() => void view(c.id)}
                className={cx("w-full cursor-pointer rounded-md px-3 py-2 text-left text-sm", open?.id === c.id ? "bg-primary/12" : "hover:bg-fg/8")}>
                <span className="font-semibold">{tr("Guest · Table {0}", c.table ?? "–")}</span>
                <span className="block text-xs text-muted">{when(c.last_active_at)} · {tr("{0} messages", c.messages)}</span>
              </button>
            </li>
          ))}
        </ul>
      </Panel>
      {!open ? <Empty icon="orders">{tr("Pick a conversation to read it.")}</Empty> : (
        <Panel title="Conversation" action={asking
          ? <span className="flex gap-2"><Button size="sm" disabled={busy} onClick={() => void remove(open.id)}>{tr("Delete for good")}</Button><Button size="sm" variant="ghost" onClick={() => setAsking(false)}>{tr("Keep")}</Button></span>
          : <Button size="sm" variant="outline" onClick={() => setAsking(true)}>{tr("Delete")}</Button>}>
          <ol className="grid gap-2 text-sm">
            {open.lines.map((l, i) => (
              <li key={i} className={cx("max-w-[85%]", l.role === "guest" ? "justify-self-end" : "justify-self-start")}>
                <p className={cx("rounded-lg px-3 py-2", l.role === "guest" ? "bg-primary/12" : "bg-low")}>{l.text}</p>
                <p className="mt-0.5 text-xs text-muted">
                  {when(l.created_at)}
                  {l.tools.length > 0 && ` · ${l.tools.map((t) => (t.ok ? t.name : `${t.name} (${tr("refused")})`)).join(", ")}`}
                  {l.action && ` · ${tr("Cart change: {0}", l.action)}`}
                  {l.checks.length > 0 && ` · ${tr("Corrected by safety checks")}`}
                </p>
              </li>
            ))}
          </ol>
        </Panel>
      )}
    </div>
  );
}

// ---- usage ----

interface Sum { turns: number; ok: number; failed: number; input_tokens: number; output_tokens: number; estimated_turns: number; avg_latency_ms: number; p95_latency_ms: number; tool_ok: number; tool_failed: number; replies_corrected: number; cancelled: number; timeouts: number; fallbacks: number; avg_first_reply_ms: number; avg_provider_ms: number; avg_model_calls: number }
export interface UsageData {
  today: Sum; last_30_days: Sum; conversations: number; messages: number;
  by_model: (Sum & { model: string })[]; failures: Record<string, number>;
  recent_errors: { at: string | null; status: string; detail: string | null; test: boolean; purpose: string }[];
  other_calls: { playground: Sum; summaries: Sum };
}

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

export function Usage() {
  const { data, error } = useGet<UsageData>(`${BASE}/usage`);
  if (error) return <Problem text={error} />;
  if (!data) return <Card className="p-5 text-sm">{tr("One moment…")}</Card>;
  const m = data.last_30_days;
  const calls = (s: Sum) => tr("{0} calls, {1} failed, {2} tokens", s.turns, s.failed, (s.input_tokens + s.output_tokens).toLocaleString());
  return (
    <>
      <Stats>
        <Stat label="Replies, 30 days" value={String(m.ok)} hint={tr("{0} failed", m.failed)} icon="spark" />
        <Stat label="Typical reply time" value={seconds(m.avg_latency_ms)} hint={tr("19 in 20 under {0}", seconds(m.p95_latency_ms))} icon="clock" tone="secondary" />
        <Stat label="Tokens, 30 days" value={(m.input_tokens + m.output_tokens).toLocaleString()} hint={m.estimated_turns > 0 ? tr("{0} in, {1} out, {2} turns estimated", m.input_tokens.toLocaleString(), m.output_tokens.toLocaleString(), m.estimated_turns) : tr("{0} in, {1} out", m.input_tokens.toLocaleString(), m.output_tokens.toLocaleString())} icon="chart" tone="accent" />
        <Stat label="Tool calls" value={String(m.tool_ok + m.tool_failed)} hint={tr("{0} refused, {1} replies corrected", m.tool_failed, m.replies_corrected)} icon="settings" tone="success" />
      </Stats>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="By model, 30 days">
          {!data.by_model.length ? <p className="text-sm text-muted">{tr("No replies yet.")}</p> : (
            <ul className="grid gap-2 text-sm">
              {data.by_model.map((r) => <li key={r.model} className="flex justify-between gap-3"><span className="min-w-0 truncate">{r.model}</span><span className="shrink-0 text-muted">{calls(r)}</span></li>)}
            </ul>
          )}
          <dl className="mt-4 grid gap-1 border-t border-line pt-3 text-sm">
            <div className="flex justify-between gap-3"><dt>{tr("Guest messages, 30 days")}</dt><dd>{data.messages}</dd></div>
            <div className="flex justify-between gap-3"><dt>{tr("First words appear after")}</dt><dd>{m.avg_first_reply_ms ? seconds(m.avg_first_reply_ms) : "–"}</dd></div>
            <div className="flex justify-between gap-3"><dt>{tr("Model calls per reply")}</dt><dd title={tr("Average time spent in the AI provider: {0}", seconds(m.avg_provider_ms))}>{m.avg_model_calls}</dd></div>
            <div className="flex justify-between gap-3"><dt>{tr("Stalled calls, 30 days")}</dt><dd>{m.timeouts}</dd></div>
            <div className="flex justify-between gap-3"><dt>{tr("Answered by the fallback provider")}</dt><dd>{m.fallbacks}</dd></div>
            <div className="flex justify-between gap-3"><dt>{tr("Stopped by the guest")}</dt><dd>{m.cancelled}</dd></div>
            <div className="flex justify-between gap-3"><dt>{tr("Playground")}</dt><dd className="text-muted">{calls(data.other_calls.playground)}</dd></div>
            <div className="flex justify-between gap-3"><dt>{tr("Chat summaries")}</dt><dd className="text-muted">{calls(data.other_calls.summaries)}</dd></div>
          </dl>
          <p className="mt-3 text-xs text-muted">{tr("Costs are not shown until provider prices are verified.")}</p>
        </Panel>
        <Panel title="Recent errors">
          {!data.recent_errors.length ? <p className="text-sm text-muted">{tr("No errors in the last 30 days.")}</p> : (
            <ul className="grid gap-2 text-sm">
              {data.recent_errors.map((e, i) => (
                <li key={i}>
                  <Badge tone="danger">{e.status}</Badge>{" "}<span className="text-xs text-muted">{when(e.at)}{e.test ? ` · ${tr("Playground")}` : ""}</span>
                  {e.detail && <p className="break-words text-xs text-muted">{e.detail}</p>}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}
