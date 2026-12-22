import { tr } from "@dineflow/i18n";
import { Badge, Button } from "@dineflow/ui";
import { PageHeader, Panel, Stat, Stats, ago, num, useLoad } from "../kit";

interface Check { key: string; label: string; status: "ok" | "warn" | "fail"; detail: string }
interface Data {
  checked_at: string;
  checks: Check[];
  readiness: { label: string; ready: boolean }[];
  errors: { jobs: { job: string; error: string; at: string }[]; ai_failures: number; ai_requests: number; server_errors: number; ai_latency_ms: number; message_failures: number; failed_logins: number };
}

const TONE = { ok: "success", warn: "warning", fail: "danger" } as const;
const WORD = { ok: "Working", warn: "Check", fail: "Problem" } as const;

/** Live health of the installation, what is still to be filled in before launch, and recent errors. */
export function Monitoring() {
  const [data, reload] = useLoad<Data>("/platform/monitoring", 30000);
  if (!data) return <p role="status" className="text-sm text-muted">{tr("Loading…")}</p>;
  const problems = data.checks.filter((c) => c.status === "fail").length;

  return (
    <>
      <PageHeader title={tr("Monitoring")} subtitle={tr("Checked {0}. Refreshes every 30 seconds.", ago(data.checked_at))}
        action={<Button size="sm" variant="outline" onClick={() => void reload()}>{tr("Check now")}</Button>} />
      <Stats>
        <Stat label={tr("Problems now")} value={num(problems)} icon="bell" tone={problems ? "danger" : "success"} />
        <Stat label={tr("Failed AI requests, 24 hours")} value={num(data.errors.ai_failures)} hint={tr("of {0}", num(data.errors.ai_requests))} icon="spark" />
        <Stat label={tr("Server errors today")} value={num(data.errors.server_errors)} icon="bell" tone={data.errors.server_errors ? "danger" : "success"} />
        <Stat label={tr("Average AI reply time, 24 hours")} value={data.errors.ai_latency_ms ? `${(data.errors.ai_latency_ms / 1000).toFixed(1)} s` : "–"} icon="spark" />
        <Stat label={tr("Failed messages, 7 days")} value={num(data.errors.message_failures)} icon="bell" tone="secondary" />
        <Stat label={tr("Failed sign-ins, 24 hours")} value={num(data.errors.failed_logins)} icon="users" tone="accent" />
      </Stats>
      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title={tr("System checks")} flush>
          <ul className="divide-y divide-line text-sm">
            {data.checks.map((c) => (
              <li key={c.key} className="flex items-center justify-between gap-3 px-4 py-2.5">
                <span>{tr(c.label)}<span className="block text-xs text-muted">{c.detail}</span></span>
                <Badge tone={TONE[c.status]}>{tr(WORD[c.status])}</Badge>
              </li>
            ))}
          </ul>
        </Panel>
        <div className="grid content-start gap-4">
          <Panel title={tr("Ready for launch")} flush>
            <ul className="divide-y divide-line text-sm">
              {data.readiness.map((r) => (
                <li key={r.label} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <span>{tr(r.label)}</span><Badge tone={r.ready ? "success" : "neutral"}>{r.ready ? tr("Done") : tr("To do")}</Badge>
                </li>
              ))}
            </ul>
          </Panel>
          <Panel title={tr("Failed background jobs")} flush>
            {data.errors.jobs.length === 0 ? <p className="p-4 text-sm text-muted">{tr("No failed jobs.")}</p> : (
              <ul className="divide-y divide-line text-sm">
                {data.errors.jobs.map((j, i) => <li key={i} className="px-4 py-2.5">{j.job}<span className="block text-xs text-muted">{j.at} · {j.error}</span></li>)}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}
