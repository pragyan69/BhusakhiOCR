export type PageImage = {
  id: string;
  name: string;
  dataUrl: string; // stored preview (JPEG, ≤1800px)
  width: number;
  height: number;
};

export type Stage = "reading" | "checking" | "done" | "error";

export type PageResult = {
  pageId: string;
  pageIndex: number; // position in this upload
  filePage: number; // page number inside its own file (0-based)
  fileName: string;
  stage: Stage;
  original?: string; // best transcription, in the document's script
  english?: string;
  languageName?: string;
  translationError?: string | null;
  error?: string;
  runId?: string;
  ms?: number;
};

export type Message = {
  id: string;
  role: "user" | "assistant";
  createdAt: number;
  images?: PageImage[];
  pages?: PageResult[];
};

export type Chat = { id: string; title: string; createdAt: number; updatedAt: number; messages: Message[] };

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
