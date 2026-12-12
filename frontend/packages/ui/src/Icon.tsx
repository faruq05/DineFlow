import type { SVGProps } from "react";

const paths = {
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm9 16-4-4",
  bag: "M5 8h14l-1 12H6L5 8Zm4 0V6a3 3 0 0 1 6 0v2",
  home: "M4 11 12 4l8 7v9h-5v-6H9v6H4v-9Z",
  spark: "M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3Zm7 12 .8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z",
  palette: "M12 3a9 9 0 1 0 0 18c1.7 0 2-1 1.5-2s-.2-2.2 1.3-2.2H17a4 4 0 0 0 4-4C21 7 17 3 12 3ZM7.5 11h.01M10 7.5h.01M14 7.5h.01M16.8 11h.01",
  close: "M6 6l12 12M18 6 6 18",
  send: "M4 12 20 4l-6 16-3-7-7-1Z",
  grip: "M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01",
  orders: "M6 3h12v18l-3-2-3 2-3-2-3 2V3Zm3 5h6M9 12h6",
  bill: "M3 6h18v12H3V6Zm9 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z",
  clock: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm0 4v4l3 2",
  table: "M3 9h18M5 9v10M19 9v10M7 5h10l4 4H3l4-4Z",
  leaf: "M5 19c0-9 6-14 15-14 0 10-5 15-13 14M5 19c3-5 6-7 10-9",
  plus: "M12 5v14M5 12h14",
  check: "M5 12l5 5 9-10",
  heart: "M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10Z",
  bell: "M6 16V11a6 6 0 0 1 12 0v5l2 2H4l2-2Zm4 4h4",
  cart: "M3 4h2l2 11h11l2-8H6M9 20h.01M17 20h.01",
  flame: "M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-9Z",
  coin: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm0 4v8M9.5 10.5c0-1 1-1.5 2.5-1.5s2.5.5 2.5 1.5-1 1.5-2.5 1.5-2.5.5-2.5 1.5 1 1.5 2.5 1.5 2.5-.5 2.5-1.5",
  drink: "M7 4h10l-1.5 16h-7L7 4Zm.5 5h9",
} as const;

export type IconName = keyof typeof paths;

export function Icon({ name, size = 20, ...rest }: SVGProps<SVGSVGElement> & { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable="false" {...rest}>
      <path d={paths[name]} />
    </svg>
  );
}
