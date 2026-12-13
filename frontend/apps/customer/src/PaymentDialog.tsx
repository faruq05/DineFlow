import { tr } from "@dineflow/i18n";
import { useState } from "react";
import { formatMoney } from "@dineflow/mocks";
import { Button, Sheet } from "@dineflow/ui";

/** Stand-in for the provider's payment page. No money moves; the server still decides what is paid. */
export function PaymentDialog({ payment, onResult, onClose }: {
  payment: { id: string; amount: number } | null;
  onResult: (outcome: "success" | "failure") => Promise<void>;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const run = (outcome: "success" | "failure") => { setBusy(outcome); void onResult(outcome).finally(() => setBusy(null)); };
  return (
    <Sheet open={!!payment} onClose={onClose} title={tr("Test payment")}>
      {payment && (
        <div className="grid gap-4 text-center">
          <p className="text-sm text-muted">{tr("This is a test screen. No money moves and no card details are asked for.")}</p>
          <p className="df-price text-4xl text-primary">{formatMoney(payment.amount)}</p>
          <Button size="lg" loading={busy === "success"} disabled={!!busy} onClick={() => run("success")}>{tr("Approve test payment")}</Button>
          <Button variant="outline" loading={busy === "failure"} disabled={!!busy} onClick={() => run("failure")}>{tr("Decline it")}</Button>
        </div>
      )}
    </Sheet>
  );
}
