import { createContext, useCallback, useContext, useState, type ReactNode } from "react";

interface ToastItem { id: number; text: string }
const Ctx = createContext<(text: string) => void>(() => {});
export const useToast = () => useContext(Ctx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const push = useCallback((text: string) => {
    const id = Date.now() + Math.random();
    setItems((s) => [...s, { id, text }]);
    setTimeout(() => setItems((s) => s.filter((t) => t.id !== id)), 3200);
  }, []);
  return (
    <Ctx.Provider value={push}>
      {children}
      <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-24 z-[60] grid justify-center gap-2 px-4">
        {items.map((t) => (
          <div key={t.id} className="df-pop rounded-full bg-fg px-4 py-2 text-sm text-bg shadow-pop">{t.text}</div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
