/*
  The Arifa website API (the backend's /v1/public endpoints; hand-off doc: WEBSITE_API.pdf).

  The calls:
    POST /v1/public/sessions                       start a conversation (Turnstile-checked)
    POST /v1/public/sessions/{id}/messages         one chat turn
    POST /v1/public/sessions/{id}/voice            a LiveKit room token for live voice
    POST /v1/public/sessions/{id}/identify         the visitor typed their phone or email
    POST /v1/public/sessions/{id}/contact          contact details the visitor gives in the chat (src/assistant/contactCapture.ts)
    POST /v1/public/sessions/{id}/events           the visitor moved (the assistant may offer help)
    POST /v1/public/enquiries                      the Contact page's enquiry desk

  Switched on by NEXT_PUBLIC_ARIFA_API_URL (e.g. https://api.arifapack.com, or
  http://localhost:4011 for the mock). Without it the assistant says she isn't available and offers WhatsApp.
  NEXT_PUBLIC_TURNSTILE_SITE_KEY is the Cloudflare Turnstile widget's key; without it the token
  is sent empty, which only a local backend (no Turnstile secret) accepts.

  The browser calls the API directly (not through our server), so the backend's per-visitor
  limits see each visitor's own address. The backend must allow this site's origin (CORS).

  The session lives in localStorage (4 Dec, backend Bug_Fix_1): every tab of the visit shares it, and an
  expired token (up to 24 h) or turning voice on RENEWS the same session (POST /sessions/{id}/renew), because a
  new session is a new visitor for the backend: new contact, new deals, an empty conversation. A visitor is
  never recognised silently: identify() is only called with details they typed themselves.
*/

const BASE = (process.env.NEXT_PUBLIC_ARIFA_API_URL || '').replace(/\/+$/, '');
const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || '';
const KEY = 'arifa-api-session';

export const apiEnabled = () => !!BASE;

export type Session = {
  session_id: string;
  session_token: string;
  expires_at: string;
  language: string;
  voice_available: boolean;
  voice_consent: boolean; // (ours: whether it was started with voice consent)
  continued?: boolean; // #299: the session continues a buyer's chat from a "continue the chat" link
};
export type MessageOut = { reply: string | null; language: string; handed_over: boolean; actions?: SiteAction[] };

/**
 * What the assistant asks the page to do (WEBSITE_API.md §2a): what to show, never how. Every action
 * was checked against the site map by the backend; `id` is the same for the same intent (do it once);
 * `resolved` holds where it lands in both languages (use the page's own).
 */
export type SiteAction = {
  id?: string;
  layer?: 'instant' | 'agent';
  resolved?: { path_en: string; path_ar: string; anchor?: string | null } | null;
} & (
  | { type: 'show_family'; family: string }
  | { type: 'show_product'; product_id: string; view?: 'quick' | 'page' }
  | { type: 'navigate'; page: string; section?: string | null }
  | { type: 'scroll_to'; section: string }
  | { type: 'factory_tour'; chapter?: string | null; seconds?: number | null }
  | { type: 'add_to_enquiry'; product_ids: string[] }
  | { type: 'fill_enquiry'; fill: Record<string, any> }
  | { type: 'ask_contact'; fields?: string[]; consents?: string[] }
);
export type VoiceOut = { livekit_url: string; token: string; room: string; language: string; expires_at: string };

/**
 * a refused call: the HTTP status and, for business errors, the problem+json `reason`. `detail` is the backend's
 * own sentence for the visitor (#224, #312: what is wrong and how to put it right); null for a network failure.
 */
export class ApiError extends Error {
  /** #231: which field a 422 `invalid` is about (`phone` / `email`), to show `detail` next to it */
  field: string | null = null;
  constructor(public status: number, public reason: string | null = null, message = '', public detail: string | null = null) {
    super(message || `Arifa API ${status}${reason ? ` (${reason})` : ''}`);
  }
}

/** the problem+json body of a refused call: its `reason` and the `detail` written for the visitor */
async function refusal(r: Response): Promise<ApiError> {
  let reason: string | null = null;
  let detail: string | null = null;
  let field: string | null = null;
  try {
    const p = await r.json();
    reason = p?.reason ?? null;
    detail = typeof p?.detail === 'string' && p.detail.trim() ? p.detail : null;
    field = typeof p?.field === 'string' ? p.field : null;
  } catch { /* no body */ }
  const e = new ApiError(r.status, reason, '', detail);
  e.field = field;
  return e;
}

// ── #182 (16 Dec): the browser remembered for 90 days (only its hash is stored by the backend) ──
const VISITOR_KEY = 'kx_visitor_key';
const VISITOR_DAYS = 90;
function visitorKey(): string | null {
  try {
    const saved = JSON.parse(localStorage.getItem(VISITOR_KEY) || 'null');
    const fresh = saved && typeof saved.key === 'string' && Date.now() - Number(saved.at) < VISITOR_DAYS * 86_400_000;
    const key: string = fresh ? saved.key : crypto.randomUUID();
    localStorage.setItem(VISITOR_KEY, JSON.stringify({ key, at: Date.now() })); // (90 days from the last visit)
    return key;
  } catch { return null; } // (private mode: an ordinary visit)
}

// ── #299 (16 Dec): the "continue the chat" link (<site>/?continue=<token>, from the quotation message) ──
const continueParam = () => {
  try { return new URLSearchParams(location.search).get('continue'); } catch { return null; }
};
/** the link's token, taken off the address bar (so a reload or a shared address doesn't reuse it) */
function takeContinueToken(): string | null {
  const token = continueParam();
  if (!token) return null;
  try {
    const url = new URL(location.href);
    url.searchParams.delete('continue');
    history.replaceState(history.state, '', url.toString());
  } catch { /* keep the address as it is */ }
  return token;
}
export const hasContinueLink = () => !!continueParam();

// ── Cloudflare Turnstile: a widget kept out of sight, run once per token we need ──
let turnstileReady: Promise<any> | null = null;
function loadTurnstile() {
  if (!SITE_KEY) return Promise.resolve(null);
  turnstileReady ||= new Promise((resolve, reject) => {
    if ((window as any).turnstile) { resolve((window as any).turnstile); return; }
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true;
    s.onload = () => resolve((window as any).turnstile);
    s.onerror = () => { turnstileReady = null; reject(new ApiError(403, 'turnstile_unavailable')); };
    document.head.appendChild(s);
  });
  return turnstileReady;
}
let widgetId: string | null = null;
async function turnstileToken(): Promise<string> {
  const ts = await loadTurnstile();
  if (!ts) return '';
  let box = document.getElementById('arifa-turnstile');
  if (!box) {
    box = document.createElement('div');
    box.id = 'arifa-turnstile';
    document.body.appendChild(box);
  }
  // out of sight, unless Cloudflare asks the visitor to tick the box: then it shows at the foot of the screen
  const showBox = (on: boolean) => {
    box.style.cssText = on
      ? 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2147483000;'
      : 'position:fixed;left:-9999px;bottom:0;';
  };
  showBox(false);
  return new Promise((resolve, reject) => {
    const opts = {
      sitekey: SITE_KEY,
      // WEB-07 (E2E_TEST_REPORT §4; re-applied 22 Dec): no `size: 'invisible'`. Cloudflare refuses it
      // ("expected compact, flexible or normal"), the widget errors, no session starts, and every first
      // message fell back to "I'm not available right now" with the tag on Offline. Invisible is the
      // widget's mode, chosen in the Cloudflare dashboard (Turnstile > the widget > Widget Mode: Invisible);
      // `interaction-only` keeps a Managed widget hidden too, and shows it only when the visitor must tick it.
      appearance: 'interaction-only',
      execution: 'execute',
      callback: (token: string) => { showBox(false); resolve(token); },
      'before-interactive-callback': () => showBox(true),
      'after-interactive-callback': () => showBox(false),
      'error-callback': (code?: string) => {
        showBox(false);
        // (a site key whose widget doesn't list this hostname fails here too: add localhost / the preview
        // domain to the widget's hostnames in Cloudflare, or leave the key empty against a local backend)
        console.warn('[Arifa] Turnstile check failed', code || '', `on ${location.hostname}`);
        reject(new ApiError(403, 'turnstile_failed'));
      },
      'expired-callback': () => { showBox(false); reject(new ApiError(403, 'turnstile_expired')); },
    };
    try {
      if (widgetId) ts.remove(widgetId);
      widgetId = ts.render(box, opts);
      ts.execute(widgetId);
    } catch {
      reject(new ApiError(403, 'turnstile_failed'));
    }
  });
}

// ── the session, kept for the visit (every tab) ──
const RENEW_GRACE_MS = 24 * 3600_000; // the backend renews a token up to 24 h past its expiry
const loadAny = (): Session | null => {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    return s && new Date(s.expires_at).getTime() + RENEW_GRACE_MS > Date.now() ? s : null;
  } catch { return null; }
};
const fresh = (s: Session | null) => !!s && new Date(s.expires_at).getTime() - Date.now() > 60_000; // (a minute's margin)
const load = (): Session | null => { const s = loadAny(); return fresh(s) ? s : null; };
const store = (s: Session | null) => {
  try { s ? localStorage.setItem(KEY, JSON.stringify(s)) : localStorage.removeItem(KEY); } catch { /* private mode */ }
};

/** the SAME session with a new token (voice turned on, or the token expired): the visit keeps its deals */
async function renewSession(old: Session, voiceConsent: boolean): Promise<Session | null> {
  try {
    const out = await call<Omit<Session, 'voice_consent'>>(`/v1/public/sessions/${old.session_id}/renew`, { voice_consent: voiceConsent }, old.session_token);
    const s = { ...out, voice_consent: voiceConsent || old.voice_consent };
    store(s);
    return s;
  } catch {
    return null; // (too old or not ours: a new session follows)
  }
}
export const currentSession = () => load();
/** the session as stored (even past its expiry), for the chat history to keep with a conversation */
export const storedSession = (): Session | null => {
  try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; }
};
/** carry on on this session (a conversation opened again from the history), or none (a new chat): the next
 *  message renews it if the backend still can (up to 24 h past its expiry), else starts a new one */
export const switchSession = (s: unknown) => store(s && typeof s === 'object' && 'session_id' in s ? (s as Session) : null);

async function call<T>(path: string, body: unknown, token?: string, waitMs = 20_000): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`${BASE}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body ?? {}),
      signal: AbortSignal.timeout(waitMs), // (a backend that never answers mustn't leave the assistant waiting)
    });
  } catch {
    throw new ApiError(0, 'network', 'The Arifa API could not be reached.');
  }
  if (r.ok) return r.json() as Promise<T>;
  throw await refusal(r);
}

/** start a new conversation (§6 step 1). `voiceConsent`: the visitor chose to talk (the mic). */
export async function startSession({ voiceConsent = false, language, continueToken = null }: { voiceConsent?: boolean; language?: string; continueToken?: string | null } = {}) {
  const out = await call<Omit<Session, 'voice_consent'>>('/v1/public/sessions', {
    turnstile_token: await turnstileToken(),
    language: language ?? null,
    voice_consent: voiceConsent,
    cookie_consent: false, // (the site sets no tracking cookies)
    country_code: null,
    visitor_key: visitorKey(), // #182: a browser seen before is a returning visitor (no greeting)
    continue_token: continueToken, // #299: the chat continues as that buyer, on their deal
  }, undefined, 30_000); // (a backend just starting up can take a while over its first session)
  const s = { ...out, voice_consent: voiceConsent };
  store(s);
  return s;
}

/** the tab's conversation, started if there isn't one (or it has expired) */
export async function ensureSession(opts: { voiceConsent?: boolean; language?: string } = {}) {
  const s = loadAny();
  if (s && fresh(s) && (!opts.voiceConsent || s.voice_consent)) return s;
  if (s) {
    const renewed = await renewSession(s, !!opts.voiceConsent);
    if (renewed) return renewed;
  }
  return startSession(opts);
}

// a call that needs the session: a 401 (expired) or 403 (Turnstile / another session's token)
// starts a fresh session and tries once more
// 22 Dec: the first message after connecting fell back to "I'm not available right now" while the next ones
// worked. Two causes, both before the backend has taken the message, so both are safe to try once more:
//  · the first session start didn't get through: a backend just starting up (no answer in time, a 502/504),
//    or the human check stumbling once → a short pause, then a fresh start
//  · the session kept in this browser is one the backend doesn't know (left from another backend, the mock,
//    or cleared on its side): 404 / 410, like an expired one (401 / 403) → renewed, else a new session
// A message the backend may have taken (it answered, or stopped mid-answer) is never sent twice.
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const worthAnotherStart = (e: unknown) =>
  !(e instanceof ApiError) || e.status === 0 || e.status === 403 || e.status === 408 || e.status === 502 || e.status === 504
  || (e.status === 503 && !e.detail); // (a 503 with words for the visitor is the backend's answer: paused, the day's limit)
// a new session, tried once more if the first try didn't get through
async function startFresh(opts: { voiceConsent?: boolean; language?: string }, first?: () => Promise<Session>): Promise<Session> {
  try {
    return await (first ? first() : startSession(opts));
  } catch (e) {
    if (!worthAnotherStart(e)) throw e;
    console.info('[Arifa] the session did not start, once more:', e instanceof ApiError ? `${e.status} ${e.reason || ''}` : e);
    store(null);
    await pause(1200);
    return startSession(opts);
  }
}
async function withSession<T>(fn: (s: Session) => Promise<T>, opts: { voiceConsent?: boolean; language?: string } = {}): Promise<T> {
  const s = await startFresh(opts, () => ensureSession(opts));
  try {
    return await fn(s);
  } catch (e) {
    if (e instanceof ApiError && (e.status === 401 || e.status === 403 || e.status === 404 || e.status === 410)) {
      console.info('[Arifa] the session was refused, a fresh one:', `${e.status} ${e.reason || ''}`);
      const renewed = await renewSession(s, !!opts.voiceConsent);
      if (renewed) return fn(renewed);
      store(null);
      return fn(await startFresh(opts));
    }
    throw e;
  }
}

/**
 * One chat turn (§6 steps 2–6), streamed: `onAction` gets each site action the moment the backend
 * knows it (live: 15–150 ms, before the reply is written), so the page can move at once. Resolves
 * with the whole turn. A backend that answers with plain JSON instead works the same way (its
 * actions are passed to `onAction` too). `reply` may be null: a person has the conversation now.
 * `context`: where the visitor is (siteContext()), sent with every message.
 */
export function sendMessage(
  text: string,
  { language, sessionLanguage, voiceConsent = false, context, onAction, onStatus }: { language?: string; sessionLanguage?: string; voiceConsent?: boolean; context?: SiteContext; onAction?: (a: SiteAction) => void; onStatus?: (text: string) => void } = {},
) {
  // `language`: only when the visitor chose one; null lets the backend answer in the language they write in
  const body = { text: text.slice(0, 2000), language: language ?? null, context: context || siteContext() };
  return withSession((s) => streamTurn(`/v1/public/sessions/${s.session_id}/messages`, body, s.session_token, onAction, onStatus), { voiceConsent, language: language ?? sessionLanguage });
}

async function streamTurn(path: string, body: unknown, token: string, onAction?: (a: SiteAction) => void, onStatus?: (text: string) => void): Promise<MessageOut> {
  let r: Response;
  // a watchdog: the turn is dropped if the backend goes silent for 45 s (it answers in 3-19 s, streaming as it goes)
  const ctl = new AbortController();
  let dog = setTimeout(() => ctl.abort(), 45_000);
  const alive = () => { clearTimeout(dog); dog = setTimeout(() => ctl.abort(), 45_000); };
  try {
    r = await fetch(`${BASE}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'text/event-stream', authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
      signal: ctl.signal,
    });
  } catch {
    clearTimeout(dog);
    throw new ApiError(0, 'network', 'The Arifa API could not be reached.');
  }
  if (!r.ok) {
    clearTimeout(dog);
    throw await refusal(r);
  }
  // plain JSON (no streaming on this backend)
  if (!(r.headers.get('content-type') || '').includes('text/event-stream') || !r.body) {
    const out = (await r.json()) as MessageOut;
    (out.actions || []).forEach((a) => onAction?.(a));
    return out;
  }
  // server-sent events: status … action … delta … done (or error)
  const out: MessageOut = { reply: null, language: '', handed_over: false, actions: [] };
  const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = '';
  let text = '';
  for (;;) {
    let chunk: ReadableStreamReadResult<string>;
    try { chunk = await reader.read(); } catch { clearTimeout(dog); throw new ApiError(0, 'network', 'The Arifa API stopped answering.'); }
    const { value, done } = chunk;
    if (done) break;
    alive();
    buf += value;
    let i;
    while ((i = buf.search(/\r?\n\r?\n/)) >= 0) {
      const block = buf.slice(0, i);
      buf = buf.slice(i).replace(/^\r?\n\r?\n/, '');
      const event = /^event:\s*(.*)$/m.exec(block)?.[1]?.trim();
      const raw = block.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trimStart()).join('\n');
      let data: any = {};
      try { data = raw ? JSON.parse(raw) : {}; } catch { continue; }
      // #313 (16 Dec): a short line while the assistant works ("Looking up aluminium containers…"); never history
      if (event === 'status') { if (typeof data.text === 'string') onStatus?.(data.text); }
      else if (event === 'action') { out.actions!.push(data); onAction?.(data); }
      else if (event === 'delta') text += data.text || '';
      else if (event === 'done') { out.language = data.language || ''; out.handed_over = !!data.handed_over; }
      // the stream's error carries a message written for the visitor (#312): it is the detail to show
      else if (event === 'error') throw new ApiError(Number(data.status) || 500, data.code || null, data.message || '', data.message || null);
    }
  }
  clearTimeout(dog);
  out.reply = text || null;
  return out;
}

/** a LiveKit room for live voice. Throws ApiError 422 'text_only' when the language has no voice. */
export async function voiceRoom({ language }: { language?: string } = {}) {
  try {
    return await withSession((s) => call<VoiceOut>(`/v1/public/sessions/${s.session_id}/voice`, {}, s.session_token), { voiceConsent: true, language });
  } catch (e) {
    // the session began without voice consent: the mic tap is that consent. Renew the SAME session with it
    // (the conversation and its deals go on); only when that fails start a new one
    if (e instanceof ApiError && e.status === 422 && e.reason === 'no_voice_consent') {
      const old = loadAny();
      const s = (old && (await renewSession(old, true))) || (store(null), await startSession({ voiceConsent: true, language }));
      return call<VoiceOut>(`/v1/public/sessions/${s.session_id}/voice`, {}, s.session_token);
    }
    throw e;
  }
}

/** the visitor typed their phone or email (§6 step 7). Always { ok: true }; 422 'invalid' = doesn't look right. */
export function identify(who: { phone?: string; email?: string; name?: string }, { language }: { language?: string } = {}) {
  const body = { phone: who.phone || null, email: who.email || null, name: who.name || null };
  if (!body.phone && !body.email) return Promise.resolve({ ok: true });
  return withSession((s) => call<{ ok: boolean }>(`/v1/public/sessions/${s.session_id}/identify`, body, s.session_token), { language });
}

// ── where the visitor is (SiteContext): sent with events, so the assistant knows "this one" ──
export type SiteContext = {
  path: string;
  page: 'home' | 'products' | 'product' | 'about' | 'quality' | 'clients' | 'contact' | 'other';
  locale: 'en' | 'ar';
  family?: string | null;
  product_id?: string | null;
  quick_view_id?: string | null;
  section?: string | null;
  enquiry_list?: string[];
  input?: 'text' | 'voice';
};

export function siteContext(extra: Partial<SiteContext> = {}): SiteContext {
  const path = location.pathname;
  const bare = path.replace(/^\/ar(?=\/|$)/, '') || '/';
  const page: SiteContext['page'] = bare === '/' ? 'home'
    : /^\/products\/[^/]+/.test(bare) ? 'product'
      : (['products', 'about', 'quality', 'clients', 'contact'].find((p) => bare === `/${p}`) as SiteContext['page']) || 'other';
  let list: string[] = [];
  try { list = (JSON.parse(localStorage.getItem('arifa-enquiry') || '[]') || []).map((i) => i.id).slice(0, 50); } catch { /* none */ }
  const qv = document.querySelector<HTMLElement>('.qv.is-open')?.dataset.productId || null;
  // the section in the middle of the screen (its id is the one the assistant scrolls to)
  const mid = document.elementFromPoint?.(innerWidth / 2, innerHeight / 2);
  const section = mid?.closest<HTMLElement>('section[id], [id].ab-chapter')?.id || null;
  return {
    path: path.slice(0, 300),
    page,
    locale: document.documentElement.lang === 'ar' ? 'ar' : 'en',
    family: new URLSearchParams(location.search).get('family'),
    product_id: page === 'product' ? bare.split('/')[2] || null : null,
    quick_view_id: qv,
    section,
    enquiry_list: list,
    input: 'text',
    ...extra,
  };
}

/** contact details from the chat (name, company, phone, email) and the two opt-ins (sent false unless ticked). Always { ok: true }. */
export function sendContact(card: {
  name?: string; company?: string; phone?: string; email?: string;
  whatsapp_opt_in: boolean; email_opt_in: boolean; consent_wording?: string;
}) {
  const body = {
    name: card.name || null, company: card.company || null, phone: card.phone || null, email: card.email || null,
    whatsapp_opt_in: !!card.whatsapp_opt_in, email_opt_in: !!card.email_opt_in, consent_wording: card.consent_wording || null,
    // 15 Dec (WP-H7) / #176: the chat's own copy; the backend reads the email and phone itself and keeps the name
    source: 'chat',
  };
  return withSession((s) => call<{ ok: boolean }>(`/v1/public/sessions/${s.session_id}/contact`, body, s.session_token));
}

export type EventType = 'page_view' | 'product_open' | 'product_dwell' | 'enquiry_add' | 'idle' | 'greeting';
export type EventOut = { reply?: string | null; actions?: any[] };

/**
 * The visitor moved. Only sent once a conversation exists (we never start one just to track a
 * visit). Usually answers nothing; sometimes a short message from the assistant (a nudge).
 */
export async function sendEvent(type: EventType, { seconds, context }: { seconds?: number; context?: SiteContext } = {}): Promise<EventOut | null> {
  const s = load();
  if (!BASE || !s) return null;
  try {
    return await call<EventOut>(`/v1/public/sessions/${s.session_id}/events`, { type, context: context || siteContext(), seconds: seconds ?? null }, s.session_token);
  } catch {
    return null; // (a missed event changes nothing for the visitor)
  }
}

/**
 * #233 / #308 (16 Dec): one greeting for a new visitor who has not written after about 40 seconds. It starts the
 * conversation if there isn't one (the greeting is the assistant speaking first); the backend decides whether to
 * answer (never for a returning visitor, never after the visitor wrote) and its `reply` is the greeting.
 */
export async function sendGreeting(context?: SiteContext): Promise<EventOut | null> {
  if (!BASE) return null;
  try {
    const s = await ensureSession({ language: isArabicPage() ? 'ar' : 'en' });
    return await call<EventOut>(`/v1/public/sessions/${s.session_id}/events`, { type: 'greeting', context: context || siteContext(), seconds: 40 }, s.session_token);
  } catch {
    return null; // (no greeting is no loss)
  }
}

/**
 * #299 (16 Dec): the site opened from a "continue the chat" link: a new session with the link's token. `true`
 * means the chat continues as that buyer, on their deal; `false` (an old or broken link) is an ordinary visit.
 */
export async function continueFromLink(): Promise<boolean> {
  const token = takeContinueToken();
  if (!BASE || !token) return false;
  try {
    store(null);
    const s = await startSession({ language: isArabicPage() ? 'ar' : 'en', continueToken: token });
    return !!s.continued;
  } catch {
    return false;
  }
}
const isArabicPage = () => {
  try { return document.documentElement.lang === 'ar' || location.pathname.startsWith('/ar'); } catch { return false; }
};

/** the enquiry desk's answer: `telegram_url` is the bot's signed link when the visitor chose Telegram and a bot
 *  is set up (#226), else null */
export type EnquiryAnswer = { ok: boolean; reference: string; reply?: string | null; telegram_url?: string | null };

/** the Contact page's enquiry desk, sent to the CRM (instead of the email app). Returns its reference,
 *  and `reply`: with a chat open, the assistant's follow-up question (null without one). */
export async function sendEnquiry(fields: Record<string, unknown>) {
  const s = load();
  const body = s
    ? { ...fields, session_id: s.session_id } // (joins the visitor's conversation, if there is one)
    : { ...fields, turnstile_token: await turnstileToken() };
  try {
    return await call<EnquiryAnswer>('/v1/public/enquiries', body, s?.session_token);
  } catch (e) {
    // the conversation's pass has expired: send it on its own, with a fresh robot check
    if (s && e instanceof ApiError && (e.status === 401 || e.status === 403)) {
      store(null);
      return call<EnquiryAnswer>('/v1/public/enquiries', { ...fields, turnstile_token: await turnstileToken() });
    }
    throw e;
  }
}
