import type { SVGProps } from "react";

const paths = {
  eye: "M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
  eyeOff: "M3 3l18 18M10.6 6.1A9.6 9.6 0 0 1 12 6c6.5 0 10 6 10 6a17 17 0 0 1-3.2 3.8M6.6 6.7C3.9 8.5 2 12 2 12s3.5 6 10 6c1.7 0 3.2-.5 4.4-1.2M9.9 9.9a3 3 0 0 0 4.2 4.2",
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
  back: "M19 12H5m6-6-6 6 6 6",
  chevron: "M9 6l6 6-6 6",
  trash: "M4 7h16M9 7V4h6v3m-8 0 1 13h8l1-13",
  share: "M12 15V4m-4 4 4-4 4 4M5 13v7h14v-7",
  user: "M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM5 20c1-4 4-5 7-5s6 1 7 5",
  users: "M9 5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7ZM3 20c.6-3.5 3-5 6-5s5.400 1.5 6 5M16 5.500a3.5 3.5 0 0 1 0 6M18 15.500c1.8.8 2.700 2.300 3 4.500",
  card: "M3 6h18v12H3V6Zm0 4h18M7 14h4",
  cash: "M3 7h18v10H3V7Zm9 2.500a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5ZM6 10v4M18 10v4",
  printer: "M7 9V4h10v5M7 17H4v-7h16v7h-3M7 14h10v6H7v-6Z",
  qr: "M4 4h6v6H4V4Zm10 0h6v6h-6V4ZM4 14h6v6H4v-6Zm10 0h2v2h-2zM18 18h2v2h-2zM18 14h2M14 18v2",
  box: "M4 8l8-4 8 4v8l-8 4-8-4V8Zm0 0 8 4 8-4M12 12v8",
  chart: "M4 20h16M7 17v-6M12 17V7M17 17v-9",
  menu: "M4 7h16M4 12h16M4 17h16",
  book: "M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3V4Zm0 13a3 3 0 0 1 3-3h11",
  settings: "M4 8h10M18 8h2M4 16h2M10 16h10M16 6v4M8 14v4",
  logout: "M10 4H5v16h5M15 8l4 4-4 4M9 12h10",
  edit: "M4 20h4L19 9l-4-4L4 16v4Zm9-13 4 4",
  pin: "M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11Zm0-13a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5Z",
  undo: "M9 7 4 12l5 5M4 12h10a6 6 0 0 1 6 6",
  log: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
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
