import { localeFor, tr } from "@dineflow/i18n";
import { Card } from "@dineflow/ui";
import type { LogRow } from "../types";
import { Empty, PageHeader, useLoad } from "../kit";

const ACTIONS: Record<string, string> = {
  login: "Signed in",
  message_sent: "Sent a message",
  platform_settings_updated: "Changed platform settings",
  credential_saved: "Saved a provider credential",
  credential_removed: "Removed a provider credential",
  login_failed: "Failed sign-in attempt",
  restaurant_created: "Created the restaurant",
  restaurant_updated: "Edited the restaurant",
  restaurant_suspended: "Suspended the restaurant",
  restaurant_activated: "Activated the restaurant",
  online_payments_enabled: "Turned online payment on",
  online_payments_disabled: "Turned online payment off",
  otp_enabled: "Turned the phone code on",
  otp_disabled: "Turned the phone code off",
  owner_invited: "Sent the owner a password link",
  role_created: "Created a role",
  role_updated: "Changed a role",
  role_deleted: "Removed a role",
  admin_created: "Added a staff account",
  admin_updated: "Edited a staff account",
  admin_disabled: "Disabled a staff account",
  admin_enabled: "Enabled a staff account",
  admin_password_reset: "Reset a staff password",
};
export const actionText = (action: string) => tr(ACTIONS[action] ?? action);

/** What changed, in words. Only fields a platform admin can edit ever appear here, never a secret. */
function details(row: LogRow): string {
  const meta = row.meta ?? {};
  if (typeof meta.reason === "string") return tr("Reason: {0}", meta.reason);
  const changed = meta.changed as Record<string, { from: string; to: string }> | undefined;
  return changed ? Object.entries(changed).map(([field, c]) => `${tr(field)}: ${c.from} → ${c.to}`).join(" · ") : "";
}

/** Everything platform admins did, newest first. */
export function Activity() {
  const [rows] = useLoad<LogRow[]>("/platform/activity", 30000);
  return (
    <>
      <PageHeader title={tr("Activity log")} subtitle={tr("What DineFlow staff did on the platform. The latest 200 actions.")} />
      {!rows ? <p role="status" className="text-sm text-muted">{tr("Loading…")}</p> : rows.length === 0 ? <Empty icon="log">{tr("Nothing has happened yet.")}</Empty> : (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-line">
            {rows.map((r) => (
              <li key={r.id} className="grid gap-0.5 px-4 py-3 text-sm sm:grid-cols-[11rem_10rem_minmax(0,1fr)] sm:gap-4">
                <time dateTime={r.at} className="text-muted">{new Date(r.at).toLocaleString(localeFor(), { dateStyle: "medium", timeStyle: "short" })}</time>
                <span className="truncate font-medium">{r.actor}</span>
                <span className="min-w-0">
                  {actionText(r.action)}{r.restaurant && <> · <span className="font-medium">{r.restaurant}</span></>}
                  {details(r) && <span className="block truncate text-xs text-muted">{details(r)}</span>}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
