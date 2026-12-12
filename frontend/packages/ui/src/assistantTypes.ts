import type { ReactNode } from "react";

export interface AssistantAction {
  label: string;
  primary?: boolean;
  /** Do something in the app. Return blocks to show the outcome. */
  onSelect: () => AssistantBlock[] | void;
}

export interface AssistantItem {
  id: string;
  title: string;
  detail?: string;
  meta?: string;
  art?: ReactNode;
  action?: AssistantAction;
}

/** Replies are structured, never a wall of text. Each block type has its own component. */
export type AssistantBlock =
  | { type: "text"; text: string }
  | { type: "items"; title?: string; items: AssistantItem[] }
  | { type: "summary"; title: string; rows: [string, string][]; total?: [string, string]; note?: string; actions?: AssistantAction[] }
  | { type: "steps"; title: string; steps: string[]; current: number }
  | { type: "options"; title: string; options: { label: string; prompt: string }[] }
  | { type: "form"; title: string; fields: { id: string; label: string; placeholder?: string; numeric?: boolean }[]; submit: string; toPrompt: (values: Record<string, string>) => string };

/** The only contract with the "brain". A real AI provider replaces the mock behind this. */
export type AssistantRespond = (prompt: string) => AssistantBlock[] | Promise<AssistantBlock[]>;
