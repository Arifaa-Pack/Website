/*
  The visitor's past conversations with Arifa, kept in this browser for 90 days (the same 90 days as the
  browser's visitor key, FRONTEND_CHANGES_16DEC.md §1.5), so they can open one again and carry on.

  Each conversation keeps its lines and the backend session it ran on. Opening it again puts that session
  back: the next message renews it (the backend renews a token up to 24 h past its expiry, src/lib/arifaApi.ts),
  so the conversation, its contact and its deals carry on. An older session can't be renewed: the next
  message starts a new one, and the backend knows the browser again by its visitor key.

  Nothing here leaves the browser. localStorage, key kx_chat_history.
*/
export type Line = { who: 'you' | 'bot' | 'wa'; text: string };
export type Chat = { id: string; started: number; updated: number; log: Line[]; session?: unknown };

const KEY = 'kx_chat_history';
const KEEP_MS = 90 * 24 * 3600_000;
const MAX_CHATS = 30; // (the newest; an older one drops off)
const MAX_LINES = 200; // (per conversation)

const read = (): Chat[] => {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) || '[]');
    const since = Date.now() - KEEP_MS;
    return Array.isArray(all) ? all.filter((c) => c && c.id && c.updated > since && Array.isArray(c.log)) : [];
  } catch { return []; }
};
const write = (all: Chat[]) => {
  try { localStorage.setItem(KEY, JSON.stringify(all.sort((a, b) => b.updated - a.updated).slice(0, MAX_CHATS))); }
  catch { /* private mode, or full: the conversation still works, it just isn't kept */ }
};

export const newChatId = () => `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

/** a line said in conversation `id` (created on its first line); `session`: the backend session it runs on */
export function addLine(id: string, started: number, line: Line, session: unknown) {
  const all = read();
  let c = all.find((x) => x.id === id);
  if (!c) { c = { id, started, updated: Date.now(), log: [] }; all.push(c); }
  c.log = [...c.log, line].slice(-MAX_LINES);
  c.updated = Date.now();
  if (session) c.session = session;
  write(all);
}
/** the session conversation `id` runs on now (a renewed token, a new session) */
export function setSession(id: string, session: unknown) {
  const all = read();
  const c = all.find((x) => x.id === id);
  if (!c || !session) return;
  c.session = session;
  write(all);
}
/** the conversations worth listing: the visitor wrote in them; newest first */
export const listChats = (): Chat[] => read().filter((c) => c.log.some((l) => l.who === 'you')).sort((a, b) => b.updated - a.updated);
export const getChat = (id: string) => read().find((c) => c.id === id) || null;
export function removeChat(id: string) { write(read().filter((c) => c.id !== id)); }
/** what the list shows for a conversation: the visitor's first line */
export const chatTitle = (c: Chat) => {
  const first = c.log.find((l) => l.who === 'you')?.text || '';
  const t = first.replace(/\s+/g, ' ').trim();
  return t.length > 64 ? `${t.slice(0, 62).trimEnd()}…` : t;
};
