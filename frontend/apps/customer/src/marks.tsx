import { tr } from "@dineflow/i18n";
import { formatMoney, type MenuItem } from "@dineflow/mocks";
import { Badge } from "@dineflow/ui";

/** What the restaurant marked or the sales show about a dish. */
export function Marks({ item }: { item: MenuItem }) {
  const marks = [
    item.offer && tr("{0}% off", item.offer.percent),
    item.special && tr("Today's special"),
    item.popular && tr("Popular"),
    item.recommended && tr("Chef's pick"),
  ].filter((m): m is string => !!m);
  return <>{marks.map((m) => <Badge key={m} tone="success">{m}</Badge>)}</>;
}

/** The usual price, struck through, while an offer is running. */
export function WasPrice({ item }: { item: MenuItem }) {
  return item.was ? <s className="df-price text-xs text-muted">{formatMoney(item.was)}</s> : null;
}
