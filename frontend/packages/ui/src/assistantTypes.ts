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
  | { type: "form"; title: string; fields: { id: string; label: string; placeholder?: string; numeric?: boolean }[]; submit: string; toPrompt: (values: Record<string, string>) => string }
  /** App-specific card (e.g. a product carousel). Rendered as-is, so it may use hooks and context. */
  | { type: "custom"; node: ReactNode };

export interface AssistantReply {
  blocks: AssistantBlock[];
  /** What the assistant understood, shown as chips under the user's request. */
  understood?: string[];
}

export interface AssistantQuickStart {
  icon: import("./Icon").IconName;
  label: string;
  prompt: string;
}

/** Earlier turns of a conversation, loaded when the panel opens. */
export type AssistantHistory = () => Promise<{ ask: string; blocks: AssistantBlock[] }[]>;

/** The only contract with the "brain": the app supplies a real AI answer for each request. */
export type AssistantRespond = (prompt: string, options?: AssistantRespondOptions) => AssistantReply | Promise<AssistantReply>;

export interface AssistantRespondOptions {
  /** Aborted when the person presses Stop. */
  signal?: AbortSignal;
  /** Call with all the text so far to show a reply while it is still being written. */
  onText?: (soFar: string) => void;
}
