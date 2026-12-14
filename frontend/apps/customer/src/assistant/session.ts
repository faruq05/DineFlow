import { useCallback, useState } from "react";
import { newKey } from "../api";

/**
 * One dining session in this browser tab: its chat id and whether the welcome has been shown. It
 * lives in sessionStorage, so closing the tab ends it, and a paid bill starts a new one.
 */
export interface ChatSession { id: string; welcomed: boolean; paid: string[] }

const fresh = (paid: string[]): ChatSession => ({ id: newKey(), welcomed: false, paid });

function read(key: string): ChatSession | null {
  try { return JSON.parse(sessionStorage.getItem(key) ?? "null") as ChatSession | null; } catch { return null; }
}
function write(key: string, value: ChatSession) {
  try { sessionStorage.setItem(key, JSON.stringify(value)); } catch { /* private browsing: lasts until reload */ }
}

/** `paid` lists this phone's orders that are paid. A new one means the bill has just been settled. */
export function useChatSession(token: string, paid: string[]) {
  const key = `dineflow.chat.${token}`;
  const [session, setSession] = useState<ChatSession>(() => {
    const saved = read(key) ?? fresh(paid);
    write(key, saved);
    return saved;
  });
  if (paid.some((id) => !session.paid.includes(id))) {
    const next = fresh(paid);
    write(key, next);
    setSession(next);
  }
  const markWelcomed = useCallback(() => setSession((s) => {
    if (s.welcomed) return s;
    const next = { ...s, welcomed: true };
    write(key, next);
    return next;
  }), [key]);
  return { ...session, markWelcomed };
}
