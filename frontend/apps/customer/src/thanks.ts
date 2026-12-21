import { useCallback, useState } from "react";

/**
 * Once every order the guest placed is paid, the menu shows a thank-you screen, once per payment.
 * The ids of paid orders that the guest has already dismissed are kept on this device.
 */
export function useSettledThanks(token: string, paidIds: string[]) {
  const key = `dineflow.thanked.${token}`;
  const [seen, setSeen] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });

  const pending = paidIds.some((id) => !seen.includes(id));
  const dismiss = useCallback(() => {
    setSeen((list) => {
      const next = [...new Set([...list, ...paidIds])];
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        /* not saved: the screen may show once more */
      }
      return next;
    });
  }, [key, paidIds]);

  return { pending, dismiss };
}
