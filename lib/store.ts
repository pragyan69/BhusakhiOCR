import { get, set, del, keys } from "idb-keyval";
import type { Chat } from "./types";

// Chats (including page previews) live in the browser's IndexedDB, not on the server.
const KEY = (id: string) => `v2chat:${id}`;

export async function loadChats(): Promise<Chat[]> {
  const ks = (await keys()).filter((k) => String(k).startsWith("v2chat:"));
  const chats = (await Promise.all(ks.map((k) => get<Chat>(k)))).filter(Boolean) as Chat[];
  // pages that were still running when the tab closed
  for (const c of chats)
    for (const m of c.messages)
      m.pages = m.pages?.map((p) =>
        p.stage === "reading" || p.stage === "translating"
          ? { ...p, stage: "error", error: "Interrupted. Press retry." }
          : p.verify === "pending"
            ? { ...p, verify: "failed", verifyNote: "The accuracy check was interrupted." }
            : p
      );
  return chats.sort((a, b) => b.updatedAt - a.updatedAt);
}

export const saveChat = (c: Chat) => set(KEY(c.id), c);
export const deleteChat = (id: string) => del(KEY(id));
