import { get, set, del, keys } from "idb-keyval";
import type { Chat } from "./types";

// Chats (including page previews) live in the browser's IndexedDB, not on the server.
const KEY = (id: string) => `v2chat:${id}`;

export async function loadChats(): Promise<Chat[]> {
  const ks = (await keys()).filter((k) => String(k).startsWith("v2chat:"));
  const chats = (await Promise.all(ks.map((k) => get<Chat>(k)))).filter(Boolean) as Chat[];
  return chats.sort((a, b) => b.updatedAt - a.updatedAt);
}

export const saveChat = (c: Chat) => set(KEY(c.id), c);
export const deleteChat = (id: string) => del(KEY(id));
