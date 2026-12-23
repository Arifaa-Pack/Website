import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import type Lenis from 'lenis';
import type { FamilyInfo, PageName, QuoteFill } from './types';
import { env } from '@/lib/env';
import { createBrain } from '@/assistant/brain';
import { continueFromLink, currentSession, hasContinueLink, sendContact, storedSession, switchSession, ApiError, apiEnabled, type EventOut, type SiteAction } from '@/lib/arifaApi';
import { enquiry } from '@/lib/enquiry';
import { initNudges } from '@/assistant/nudges';
import { askedFor, extractContact, type ContactFields, type Expecting } from '@/assistant/contactCapture';
import type { LiveVoice } from '@/assistant/liveVoice';
import { isArPage, lhc, pageLang, tc } from '@/i18n/client';
import { richInto, youInto, type RichDeps } from '@/assistant/richText';
import { addLine, chatTitle, getChat, listChats, newChatId, removeChat, type Line } from '@/assistant/history';
import { initDock } from '@/assistant/dock';

/*
  Arifa: the site's assistant panel, run entirely by the Arifa backend (src/lib/arifaApi.ts,
  WEBSITE_API.md). There is no built-in or scripted assistant: every answer comes from the backend.

    Type a message (the text box), tap a suggestion, or tap the mic for a live voice call (LiveKit).
    The backend answers with a reply and site actions: show a family, open a product, go to a page,
    scroll to a section, the factory, add to the enquiry list, fill in the enquiry desk, or ask for
    contact details (the contact card). The page carries each action out with its own moves: her
    pointer, the filters, the quick view, the enquiry desk.

  Without the backend (NEXT_PUBLIC_ARIFA_API_URL empty, or not reachable), she says she isn't
  available and offers WhatsApp click-to-chat.
*/

const KEY = 'arifa-assist';
const load = () => { try { return JSON.parse(sessionStorage.getItem(KEY) || 'null') || {}; } catch { return {}; } };
const save = (s) => { try { sessionStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode */ } };
const wait = (s) => new Promise<void>((r) => { gsap.delayedCall(s, r); });
const centre = (el) => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
const visible = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';

// shortcuts under the greeting: each is sent to the backend as if typed
// short enough to sit on one line
const SUGGEST = [
  { label: tc('Containers'), q: tc('aluminium containers') },
  { label: tc('Microwave tubs'), q: tc('microwave containers') },
];
const GREETING = tc('Hi, welcome to Arifa Pack! What are you looking for today?');
const VOICE_LABEL: Record<string, string> = Object.fromEntries(Object.entries({
  off: '', // (no line when idle: the text box's placeholder says it)
  connecting: 'Connecting…',
  listening: 'Listening… go ahead',
  thinking: 'Thinking…',
  speaking: 'Speaking…',
  rejoining: 'Reconnecting the call…',
  tap: 'Tap the mic to hear Arifa',
  unavailable: 'Voice isn’t available right now. You can type instead.',
}).map(([k, v]) => [k, tc(v)]));

// what the orb's caption says while she is on voice (the mic in the chat, tapped)
const ORB_LABEL: Record<string, string> = Object.fromEntries(Object.entries({
  connecting: 'Connecting…',
  rejoining: 'Reconnecting…',
  listening: 'Listening…',
  thinking: 'Thinking…',
  speaking: 'Arifa',
  tap: 'Tap the leaf to hear Arifa',
  unavailable: 'Voice isn’t available right now. You can type instead.',
}).map(([k, v]) => [k, tc(v)]));
const HINT = 'arifa-dock-hint';
const LOG_KEEP = 40; // lines of the conversation kept on screen and from page to page (the expanded chat shows them all)

export type HeroAssist = {
  labelFor(id: string): HTMLElement | null;
  bringToFront(id: string): Promise<void>;
  hold(on: boolean): void;
  pulse?(): void;
  hubRect?(): DOMRect;
  faceHub?(): Promise<void>;
  setHub?(on: boolean): void;
};

// what the pages' start scripts use (the same shape when the page has no assistant)
type AssistApi = {
  handoff(id: string): void;
  start(o?: { quiet?: boolean }): Promise<void>;
  opening(h?: HeroAssist | null): Promise<void>;
  arrive(): Promise<void>;
};

export function initAssistant({ page, lenis, hero: heroIn = null }: { page: PageName; lenis?: Lenis; hero?: HeroAssist | null }) {
  const card = document.querySelector<HTMLElement>('[data-assist]');
  if (!card) return { handoff(_id: string) {}, async start(_o: { quiet?: boolean } = {}) {}, async opening(_h?: HeroAssist | null) {}, async arrive() {} };
  // already set up on this page (the dev server's hot reload runs the page script again): hand back the
  // same assistant, so the leaf, the chat and their listeners are never built twice
  const prior = (card as HTMLElement & { __arifa?: AssistApi }).__arifa;
  if (prior) return prior;
  let hero = heroIn; // (home: the hero's ring, handed over by opening())
  const greeting = card.dataset.greeting || GREETING; // (the CMS's greeting, site.assistant, when it has one)
  const log = card.querySelector<HTMLElement>('[data-assist-log]');
  const statusEl = card.querySelector<HTMLElement>('[data-assist-status]');
  const chipsEl = card.querySelector<HTMLElement>('[data-assist-chips]');
  const voiceEl = card.querySelector<HTMLElement>('[data-assist-voice]');
  const mic = card.querySelector<HTMLElement>('[data-assist-mic]');
  // the message box: a text area that grows with what's typed (up to five lines, then it scrolls)
  const textBox = () => card.querySelector<HTMLTextAreaElement>('[data-assist-type] textarea');
  const dock = document.querySelector<HTMLElement>('[data-assist-dock]');
  const leafBox = dock.querySelector<HTMLElement>('[data-assist-leaf]');
  const capEl = document.querySelector<HTMLElement>('[data-assist-cap]');
  const capState = capEl?.querySelector<HTMLElement>('[data-assist-cap-state]');
  const capLine = capEl?.querySelector<HTMLElement>('[data-assist-cap-line]');
  const pointer = document.querySelector<HTMLElement>('[data-assist-cursor]');
  // phone: the bar at the foot of the screen stands in for the leaf (the chat slides up from it).
  // (the same breakpoint as env.small, read live: a turned phone or a resized window follows it)
  const bar = document.querySelector<HTMLElement>('[data-assist-bar]');
  const barDone = bar?.querySelector<HTMLElement>('[data-assist-bar-done]');
  const barLive = bar?.querySelector<HTMLElement>('[data-assist-bar-live]');
  const barMic = bar?.querySelector<HTMLElement>('[data-assist-bar-mic]');
  const phoneMq = window.matchMedia('(max-width: 720px)');
  const phone = () => !!bar && phoneMq.matches;
  // (a phone shows the whole conversation too: her replies as cards there, as in the bigger chat: assistant.css)
  const roomy = () => card.classList.toggle('is-roomy', phoneMq.matches);
  roomy();
  phoneMq.addEventListener('change', roomy);
  let families: FamilyInfo[] = [];
  try { families = JSON.parse(document.getElementById('family-data').textContent); } catch { /* none */ }
  const fam = (id) => families.find((f) => f.id === id);
  const brain = createBrain();

  // ── the leaf, cut from the nav's own logo (leaves only) ──
  const navSvg = document.querySelector<SVGSVGElement>('[data-nav-logo] .logo-svg');
  if (navSvg) {
    const b = navSvg.querySelector<SVGGraphicsElement>('.logo-leaves').getBBox();
    const make = (id: string) => {
      const svg = navSvg.cloneNode(true) as SVGSVGElement;
      svg.querySelector('.logo-word')?.remove();
      svg.querySelector('linearGradient').id = id;
      svg.querySelector('.logo-leaves').setAttribute('fill', `url(#${id})`);
      svg.setAttribute('viewBox', `${b.x} ${b.y} ${b.width} ${b.height}`);
      svg.removeAttribute('class');
      return svg;
    };
    // (replace, never add: one leaf in the dock and one in the badge, however often this runs)
    leafBox.replaceChildren(make('arifa-leaf-dock'));
    card.querySelector<HTMLElement>('[data-assist-badge]').replaceChildren(make('arifa-leaf-badge'));
    bar?.querySelector<HTMLElement>('[data-assist-bar-leaf]')?.replaceChildren(make('arifa-leaf-bar'));
  }

  const state = load();
  let busy = false;
  // #6 (21 Dec): while she answers (and does what the answer asks: the page moves, another page opens) the
  // visitor can type their next message, but it is sent only once she has finished
  const setBusy = (on: boolean) => {
    busy = on;
    card.classList.toggle('is-answering', on);
    const send = card.querySelector<HTMLButtonElement>('[data-assist-type] .assist__send');
    if (send) {
      send.disabled = on;
      send.setAttribute('aria-label', tc(on ? 'Arifa is answering: send once she has finished' : 'Send'));
      send.title = on ? tc('Arifa is answering…') : '';
    }
    if (!on) setTimeout(() => { if (!busy) restoreChips(); }, 0); // (the answer is in: the suggestions come back under it)
  };
  let queued: { text: string; input: 'text' | 'voice' } | null = null;
  let flying = false;

  // ── the conversation on screen ──
  // Once the visitor has used her (typed, tapped a suggestion, opened her, started a call), the card
  // stays open from page to page, with the last lines of the conversation, until they press ✕.
  // (state.open and state.log live in sessionStorage: this tab only, gone when it closes)
  const remember = (who: 'you' | 'bot' | 'wa', text: string) => {
    if (!text) return;
    state.log = [...(state.log || []), { who, text }].slice(-LOG_KEEP);
    if (!state.chatId) { state.chatId = newChatId(); state.chatStarted = Date.now(); }
    save(state);
    // (and into the visitor's 90-day history, with the backend session it runs on: src/assistant/history.ts)
    addLine(state.chatId, state.chatStarted, { who, text }, storedSession());
  };
  const keepOpen = (on: boolean) => {
    if (!!state.open === on) return;
    state.open = on;
    save(state);
  };
  const trim = () => { while (log.children.length > LOG_KEEP) log.firstElementChild.remove(); };
  // phone: the one line the closed bar says. 'done': what she did on the page (✓); 'note': a word from
  // her while the chat is closed. Kept from page to page (state.done) until the next turn starts
  const barLine = (text: string | null, kind: 'done' | 'note' = 'done') => {
    state.done = text ? { text, kind } : null;
    save(state);
    if (!bar) return;
    barDone.textContent = text || '';
    bar.dataset.kind = kind;
    bar.classList.toggle('is-done', !!text);
    if (text && !env.reduced) { bar.classList.remove('is-news'); void bar.offsetWidth; bar.classList.add('is-news'); }
  };
  const bubble = (who, text) => {
    const li = document.createElement('li');
    li.className = `assist__msg assist__msg--${who}`;
    if (who === 'you' && text) youInto(li, text, rich);
    else li.textContent = text;
    log.appendChild(li);
    trim();
    if (who === 'you') { keepOpen(true); remember('you', text); } else remember('bot', text);
    gsap.from(li, { opacity: 0, y: 8, duration: 0.4, ease: 'expo.out' });
    log.scrollTop = log.scrollHeight;
    return li;
  };
  let liveLi = null; // what the visitor is saying, as they say it
  const live = (text) => {
    if (!liveLi) { liveLi = bubble('you', text); liveLi.classList.add('is-live'); }
    else liveLi.textContent = text;
  };
  const heard = (text) => {
    if (liveLi) { youInto(liveLi, text, rich); liveLi.classList.remove('is-live'); liveLi = null; }
    else bubble('you', text);
  };


  // live voice: a LiveKit call with the backend's voice agent (src/assistant/liveVoice.ts)
  let liveVoice: LiveVoice | null = null;
  // the voice orb: the leaf tapped once. She listens and answers in the corner, no text box
  let orb = false;
  // the orb's caption sits beside the leaf, on the side of the page with room for it
  // what she is showing on the page now (a product card, a section heading): her note sits beside it
  let focusEl: HTMLElement | null = null;
  const tagEl = capEl ? Object.assign(document.createElement('span'), { className: 'assist-tag', hidden: true, textContent: tc('Arifa · pick') }) : null;
  if (tagEl) { tagEl.setAttribute('aria-hidden', 'true'); document.body.appendChild(tagEl); }
  const onScreen = (r: DOMRect) => r.bottom > 90 && r.top < innerHeight - 40 && r.right > 0 && r.left < innerWidth && r.width > 0;
  function placeCap() {
    if (!capEl || capEl.hidden) return;
    const f = focusEl?.isConnected ? focusEl.getBoundingClientRect() : null;
    if (tagEl) tagEl.hidden = !(f && onScreen(f));
    if (f && onScreen(f)) {
      if (tagEl) Object.assign(tagEl.style, { left: `${Math.max(8, f.left + 10)}px`, top: `${Math.max(86, f.top - 16)}px` });
      const w = capEl.offsetWidth || 280;
      const h = capEl.offsetHeight || 90;
      const gap = 14;
      let x: number; let y = Math.min(innerHeight - h - 12, Math.max(90, f.top + Math.min(24, f.height * 0.2)));
      if (f.right + gap + w <= innerWidth - 12) { x = f.right + gap; capEl.dataset.side = 'right'; }
      else if (f.left - gap - w >= 12) { x = f.left - gap - w; capEl.dataset.side = 'left'; }
      else { x = Math.min(innerWidth - w - 12, Math.max(12, f.left)); y = f.bottom + gap + h < innerHeight ? f.bottom + gap : Math.max(90, f.top - gap - h); capEl.dataset.side = 'below'; }
      Object.assign(capEl.style, { left: `${x}px`, top: `${y}px`, bottom: 'auto' });
      capEl.classList.add('is-on-page');
      return;
    }
    capEl.classList.remove('is-on-page');
    delete capEl.dataset.side;
    const r = (phone() ? bar : dock).getBoundingClientRect(); // (phone: above the bar)
    const w = capEl.offsetWidth || 260;
    const left = r.left + r.width / 2 < innerWidth / 2;
    const high = r.top + r.height / 2 < innerHeight / 2;
    const x = left ? r.left : r.right - w;
    Object.assign(capEl.style, {
      left: `${Math.min(innerWidth - w - 12, Math.max(12, x))}px`,
      top: high ? `${r.bottom + 16}px` : 'auto',
      bottom: high ? 'auto' : `${innerHeight - r.top + 16}px`,
    });
    capEl.classList.toggle('is-left', left);
    capEl.classList.toggle('is-high', high);
  }
  let capTimer: ReturnType<typeof setTimeout> | null = null;
  const showCap = (label: string, line = '', { hideIn = 0 } = {}) => {
    if (!capEl) return;
    if (capTimer) { clearTimeout(capTimer); capTimer = null; }
    capState.textContent = label;
    capLine.textContent = line;
    capLine.hidden = !line;
    const was = capEl.hidden;
    capEl.hidden = false;
    placeCap();
    if (was && !env.reduced) gsap.fromTo(capEl, { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.45, ease: 'expo.out' });
    if (hideIn) capTimer = setTimeout(hideCap, hideIn);
  };
  // she points at something: it is outlined, with her tag on it, until she moves on
  function focusOn(el: HTMLElement | null) {
    if (focusEl === el) return;
    focusEl?.classList.remove('is-assist-focus');
    focusEl = el;
    el?.classList.add('is-assist-focus');
    if (!el && tagEl) tagEl.hidden = true;
    placeCap();
  }
  let capRaf = 0;
  window.addEventListener('scroll', () => { if (capEl && !capEl.hidden && !capRaf) capRaf = requestAnimationFrame(() => { capRaf = 0; placeCap(); }); }, { passive: true });
  function hideCap() {
    focusOn(null);
    if (!capEl || capEl.hidden) return;
    if (capTimer) { clearTimeout(capTimer); capTimer = null; }
    gsap.to(capEl, { opacity: 0, y: 8, duration: 0.3, ease: 'power2.in', onComplete: () => { capEl.hidden = true; gsap.set(capEl, { clearProps: 'opacity,transform' }); } });
  }
  const setVoiceState = (s) => {
    card.dataset.voice = s;
    if (liveVoice) card.classList.remove('is-invite');
    mic.setAttribute('aria-pressed', String(!!liveVoice));
    mic.setAttribute('aria-label', tc(liveVoice ? 'End the voice call' : 'Talk to Arifa'));
    voiceEl.textContent = VOICE_LABEL[s] || '';
    dock.dataset.voice = s;
    if (bar) {
      bar.dataset.voice = s;
      barLive.textContent = ORB_LABEL[s] || '';
      barMic.setAttribute('aria-pressed', String(!!liveVoice));
      barMic.setAttribute('aria-label', mic.getAttribute('aria-label'));
    }
    if (orb && capState) { capState.textContent = ORB_LABEL[s] || ''; placeCap(); }
  };

  // links in her words can be tapped (#165: the wa.me link when the visitor chose WhatsApp; the t.me link for
  // Telegram, 4 Dec §3.3): WhatsApp and Telegram as buttons, any other web address as a link. Only http(s).
  // a pill's label as the site's own buttons have it (base.css .btn__text): on hover it rolls up and
  // the fill rises (assistant.css), the same move as "عربي" and "Request a quote" in the header
  function pillLabel(el: HTMLElement, text: string) {
    const s = document.createElement('span');
    s.className = 'btn__text';
    s.dataset.text = text;
    s.textContent = text;
    el.replaceChildren(s);
  }
  function linkEl(url: string): HTMLAnchorElement {
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener';
    let host = '';
    try { host = new URL(url).hostname.replace(/^www\./, ''); } catch { /* not a URL: shown as written */ }
    if (host === 't.me' || host === 'telegram.me') { a.className = 'assist__linkbtn assist__linkbtn--tg'; pillLabel(a, tc('Continue on Telegram')); }
    else if (host === 'wa.me' || host === 'api.whatsapp.com') { a.className = 'assist__linkbtn assist__linkbtn--wa'; pillLabel(a, tc('Continue on WhatsApp')); }
    else { a.className = 'assist__link'; a.textContent = url; }
    return a;
  }
  // what her replies need to lay themselves out: links, our product numbers (#product-refs), dates, labels
  const productRefs = new Map<string, { href: string; name: string; pack?: string }>();
  try {
    (JSON.parse(document.getElementById('product-refs')?.textContent || '[]') as [string, string, string, string?][])
      .forEach(([ref, href, name, pack]) => productRefs.set(ref.toUpperCase(), { href, name, pack }));
  } catch { /* none: numbers stay plain */ }
  const rich: RichDeps = { link: linkEl, product: (ref) => productRefs.get(ref.toUpperCase()) || null, lang: pageLang(), t: tc };
  // one word of her line into its span: text, or a link (a word can hold a line break: #179)
  function wordInto(w: HTMLElement, word: string) {
    word.split(/(\n+)/).forEach((part) => {
      const m = /^(https?:\/\/\S+?)([.,;:!?)]*)$/.exec(part);
      if (!m) { w.appendChild(document.createTextNode(part)); return; }
      w.appendChild(linkEl(m[1]));
      if (m[2]) w.appendChild(document.createTextNode(m[2]));
    });
  }
  // a line as captions: every word there but dim, lit one by one at the pace it's said
  const pace = (text) => (env.reduced ? 0.01 : Math.min(5.5, Math.max(1.2, text.length / 14.5)));
  const caption = (li, text, duration) => {
    const spans = richInto(li, text, rich); // (paragraphs, lists, details, references: src/assistant/richText.ts)
    let lit = 0;
    const o = { n: 0 };
    const tween = gsap.to(o, {
      n: spans.length, duration, ease: 'none',
      onUpdate: () => {
        const k = Math.min(spans.length, Math.ceil(o.n));
        while (lit < k) { spans[lit - 1]?.classList.remove('now'); spans[lit].classList.add('on', 'now'); lit++; }
      },
    });
    const finish = () => { tween.kill(); spans.forEach((w) => { w.classList.add('on'); w.classList.remove('now'); }); };
    return { tween, finish };
  };

  // ── she's thinking: one bubble, from the moment the visitor sends until her reply starts. A ring in our
  // greens turns round the leaf, and the line under it shimmers: "Thinking…", then what the backend says
  // it is doing ("Looking up aluminium containers…", its `status` events, #313). Never kept in the log. ──
  let thinkingLi: HTMLLIElement | null = null;
  function showThinking() {
    if (thinkingLi?.isConnected) return;
    const li = document.createElement('li');
    li.className = 'assist__msg assist__msg--bot assist__thinking';
    li.setAttribute('role', 'status');
    li.innerHTML = '<span class="assist__think-mark" aria-hidden="true"><span class="assist__orbs"><i></i><i></i><i></i><b></b><b></b></span></span><span class="assist__think-text"></span>'; // (the glass orbs: assistant.css)
    li.querySelector('.assist__think-text').textContent = tc('Thinking…');
    log.appendChild(li);
    trim();
    if (!env.reduced) gsap.from(li, { opacity: 0, y: 8, duration: 0.4, ease: 'expo.out' });
    log.scrollTop = log.scrollHeight;
    thinkingLi = li;
  }
  // (each new step keeps the bubble in view, unless the visitor has scrolled up to read)
  const nearEnd = () => log.scrollHeight - log.scrollTop - log.clientHeight < 90;
  function thinkingStep(text: string) {
    const t = thinkingLi?.querySelector<HTMLElement>('.assist__think-text');
    if (!t || !text || t.textContent === text) return;
    const stick = nearEnd();
    const put = () => { t.textContent = text; if (stick) log.scrollTop = log.scrollHeight; };
    if (env.reduced) { put(); return; }
    gsap.to(t, { opacity: 0, y: -4, duration: 0.18, ease: 'power2.in', onComplete: () => { put(); gsap.fromTo(t, { opacity: 0, y: 4 }, { opacity: 1, y: 0, duration: 0.3, ease: 'expo.out' }); } });
  }
  // (her reply takes the bubble over; a turn that ends with nothing to say removes it)
  function takeThinking(): HTMLLIElement | null {
    const li = thinkingLi;
    thinkingLi = null;
    if (!li?.isConnected) return null;
    gsap.killTweensOf(li.querySelector('.assist__think-text'));
    li.className = 'assist__msg assist__msg--bot';
    li.removeAttribute('role');
    li.textContent = '';
    return li;
  }
  const dropThinking = () => { takeThinking()?.remove(); };

  // Arifa's line (the backend's reply): it lights up word by word as captions
  const say = async (text) => {
    let li = takeThinking();
    if (!li) {
      li = document.createElement('li');
      li.className = 'assist__msg assist__msg--bot';
      li.innerHTML = '<span class="assist__dots" aria-hidden="true"><i></i><i></i><i></i></span>';
      log.appendChild(li);
      trim();
      gsap.from(li, { opacity: 0, y: 8, duration: 0.4, ease: 'expo.out' });
      await wait(env.reduced ? 0 : 0.35);
    }
    const cap = caption(li, text, pace(text));
    remember('bot', text);
    noteAsk(text);
    log.scrollTop = log.scrollHeight;
    await cap.tween;
    cap.finish();
    log.scrollTop = log.scrollHeight;
  };
  // what she's doing: a task (`busy`), or an invitation (`invite`)
  const status = (text, kind = 'busy') => {
    statusEl.dataset.kind = kind;
    statusEl.innerHTML = text ? `<i aria-hidden="true"></i><span>${text}</span>` : '';
  };
  const chips = (list) => {
    chipsEl.innerHTML = '';
    list.forEach((c) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'assist__chip';
      pillLabel(b, c.label);
      // the quote is the one to act on, so it leads the row (always in view); the rest are questions to ask her
      const quote = /quote|عرض/i.test(`${c.label} ${c.q}`);
      if (quote) b.dataset.kind = 'quote';
      b.insertAdjacentHTML('beforeend', '<svg class="assist__chip-go" viewBox="0 0 12 12" aria-hidden="true"><path d="M3.5 8.5l5-5M4.5 3.5h4v4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>');
      b.addEventListener('click', () => { bubble('you', c.label); handle(c.q); });
      if (quote) chipsEl.prepend(b); else chipsEl.appendChild(b);
    });
    if (list.length) gsap.from(chipsEl.children, { opacity: 0, y: 6, duration: 0.5, stagger: 0.05, ease: 'expo.out' });
  };
  // the suggestions sit under the conversation whenever the box is free for a new question
  // (opened, reloaded, a page changed, an answer finished, a chat resumed)
  // (only the ones not asked yet in this chat: a used suggestion never comes back, and when none
  // are left the row stays empty; a new chat starts with all of them again)
  function restoreChips() {
    if (busy || liveVoice || chipsEl.children.length || !log.children.length) return;
    const norm = (x: string) => x.trim().toLowerCase();
    const asked = new Set((state.log || []).filter((m: Line) => m.who === 'you').map((m: Line) => norm(m.text)));
    const left = SUGGEST.filter((c) => !asked.has(norm(c.label)) && !asked.has(norm(c.q)));
    if (left.length) chips(left);
  }

  // ── where the card sits: beside the hero's leaves, or docked above the leaf on the right ──
  const placeBesideHub = () => {
    if (env.small) { Object.assign(card.style, { left: '16px', top: 'auto', bottom: '16px' }); return; }
    const r = hero.hubRect();
    const w = card.offsetWidth || 340;
    Object.assign(card.style, { left: `${Math.min(r.right + 28, innerWidth - w - 24)}px`, top: `${Math.max(90, r.top + r.height * 0.05)}px`, bottom: '' });
  };
  // the leaf moved by the visitor: the card opens beside it (above it, or below it near the top),
  // on the side of the page with room for it
  const placeNearDock = () => {
    // phone: the chat is a sheet over the foot of the screen (assistant.css), wherever the leaf was left
    if (phone()) { card.classList.remove('is-free'); Object.assign(card.style, { left: '', top: '', bottom: '', right: '' }); return; }
    const moved = dock.classList.contains('is-moved') && !dock.hidden;
    card.classList.toggle('is-free', moved);
    if (!moved) { Object.assign(card.style, { left: '', top: '', bottom: '', right: '' }); return; }
    const r = dock.getBoundingClientRect();
    const w = card.offsetWidth || 300;
    const left = r.left + r.width / 2 < innerWidth / 2;
    const high = r.top + r.height / 2 < innerHeight / 2;
    const x = left ? r.left : r.right - w;
    Object.assign(card.style, {
      left: `${Math.min(innerWidth - w - 12, Math.max(12, x))}px`, right: 'auto',
      top: high ? `${r.bottom + 16}px` : 'auto',
      bottom: high ? 'auto' : `${innerHeight - r.top + 16}px`,
    });
  };
  const openCard = (docked) => {
    if (!hero?.hubRect) docked = true;
    card.hidden = false;
    card.classList.toggle('is-docked', docked);
    if (docked) placeNearDock();
    else { card.classList.remove('is-free'); placeBesideHub(); }
    restoreChips();
  };
  const isDocked = () => !dock.hidden;

  // the leaf leaves the centre of the hero and docks bottom-right; the card follows it
  async function flyToDock() {
    if (isDocked()) return;
    const before = card.getBoundingClientRect();
    flying = true;
    if (hero?.faceHub && hero.hubRect && hero.setHub && !env.reduced) {
      await hero.faceHub();
      const from = hero.hubRect();
      dock.hidden = false;
      const to = leafBox.getBoundingClientRect();
      hero.setHub(false);
      gsap.fromTo(leafBox, {
        x: from.left + from.width / 2 - (to.left + to.width / 2),
        y: from.top + from.height / 2 - (to.top + to.height / 2),
        scale: from.height / to.height,
      }, { x: 0, y: 0, scale: 1, duration: 1.15, ease: 'expo.inOut' });
    } else {
      dock.hidden = false;
      hero?.setHub?.(false);
    }
    openCard(true);
    const after = card.getBoundingClientRect();
    if (!env.reduced) gsap.fromTo(card, { x: before.left - after.left, y: before.top - after.top }, { x: 0, y: 0, duration: 1.1, ease: 'expo.inOut', clearProps: 'transform' });
    state.docked = true;
    save(state);
    await wait(env.reduced ? 0 : 1.15);
    flying = false;
  }

  // ── her pointer ──
  const pos = { x: innerWidth - 60, y: innerHeight - 80 };
  const setPointer = () => gsap.set(pointer, { x: pos.x, y: pos.y });
  const showPointer = () => {
    if (+getComputedStyle(pointer).opacity > 0.5) return;
    [pos.x, pos.y] = isDocked() ? centre(phone() ? bar.querySelector('.assist-bar__leaf') : leafBox) : [innerWidth / 2, innerHeight / 2];
    setPointer();
    gsap.to(pointer, { opacity: 1, scale: 1, duration: 0.35, ease: 'back.out(2)' });
  };
  const hidePointer = () => gsap.to(pointer, { opacity: 0, scale: 0.6, duration: 0.3 });
  // glide along a gentle arc; the target is re-read every frame so it can still be moving
  const moveTo = (target, dur = 1.1) => {
    const sx = pos.x, sy = pos.y;
    const o = { t: 0 };
    return gsap.to(o, {
      t: 1, duration: env.reduced ? 0.01 : dur, ease: 'power2.inOut',
      onUpdate: () => {
        const [ex, ey] = target();
        const mx = (sx + ex) / 2 - (ey - sy) * 0.22, my = (sy + ey) / 2 + (ex - sx) * 0.22;
        const t = o.t, u = 1 - t;
        pos.x = u * u * sx + 2 * u * t * mx + t * t * ex;
        pos.y = u * u * sy + 2 * u * t * my + t * t * ey;
        setPointer();
      },
    });
  };
  const press = async (el, act = () => el.click()) => {
    el.classList.add('is-assist-target');
    const ring = document.createElement('span');
    ring.className = 'assist-ripple';
    document.body.appendChild(ring);
    gsap.set(ring, { x: pos.x, y: pos.y });
    gsap.fromTo(ring, { scale: 0.3, opacity: 1 }, { scale: 1.6, opacity: 0, duration: 0.6, ease: 'power2.out', onComplete: () => ring.remove() });
    await gsap.fromTo(pointer, { scale: 1 }, { scale: 0.82, duration: 0.12, yoyo: true, repeat: 1 });
    await wait(0.15);
    el.classList.remove('is-assist-target');
    act();
  };
  // type into a real form field, a character at a time
  const typeInto = async (field, text) => {
    if (!field || !text) return;
    await moveTo(() => centre(field), 0.8);
    await press(field, () => field.focus({ preventScroll: true }));
    field.value = '';
    for (const ch of text) {
      field.value += ch;
      field.dispatchEvent(new Event('input', { bubbles: true }));
      await wait(env.reduced ? 0 : 0.03);
    }
  };

  // `quiet`: asked by the backend, which speaks for itself: just show the family (no line of our own,
  // no product opened on top)
  async function showFamily(f, { quiet = false } = {}) {
    if (page !== 'home' && page !== 'products') {
      state.pending = { kind: 'family', id: f.id, quiet };
      save(state);
      window.location.href = lhc(`/products?family=${f.id}`);
      return;
    }
    if (page === 'home') {
      await flyToDock();
      status(tc('Finding {name}…', { name: f.name }));
      showPointer();
      state.pending = { kind: 'family', id: f.id, quiet };
      save(state);
      const label = hero?.labelFor(f.id);
      if (label) {
        // turn the ring until that family is at the front, and click it
        hero.hold(true);
        const link = label.querySelector('a');
        await Promise.all([hero.bringToFront(f.id), moveTo(() => centre(link), 1.5)]);
        await wait(0.2);
        status(tc('Opening the catalogue…'));
        await press(link);
      } else {
        const nav = [...document.querySelectorAll<HTMLAnchorElement>('.nav__links a')].find((a) => a.getAttribute('href') === lhc('/products'));
        const go = () => (window.location.href = lhc(`/products?family=${f.id}`));
        if (visible(nav)) { await moveTo(() => centre(nav), 1.2); status(tc('Opening the catalogue…')); await press(nav, go); } else go();
      }
      return;
    }
    // products page: close any open product, click the family chip, then open one
    showPointer();
    const qvClose = document.querySelector<HTMLElement>('.qv.is-open .qv__close');
    if (qvClose) {
      status(tc('Closing this one…'));
      await moveTo(() => centre(qvClose), 0.9);
      await press(qvClose);
      await wait(0.8);
    }
    status(tc('Filtering to {name}…', { name: f.name }));
    await scrollToGrid();
    const chip = document.querySelector<HTMLElement>(`.cat-chip[data-family="${f.id}"]`);
    if (chip && !chip.classList.contains('is-active')) {
      await moveTo(() => centre(chip), 1.1);
      await press(chip);
      await wait(1.1);
    }
    if (quiet) { hidePointer(); status(''); return; }
    await openFirst(f);
  }

  const scrollToGrid = async () => {
    const grid = document.getElementById('catalogue');
    if (!grid) return;
    const top = grid.getBoundingClientRect().top + window.scrollY - 10;
    if (Math.abs(window.scrollY - top) > 40) {
      lenis?.scrollTo(top, { duration: 1.1 });
      await wait(1.2);
    }
  };

  // open a product card with her pointer: bring it on screen and click it
  async function openProductCard(pc, label = tc('Opening one for you…')) {
    const r = pc.getBoundingClientRect();
    if (r.top < 120 || r.bottom > innerHeight - 40) {
      lenis?.scrollTo(pc, { offset: -innerHeight * 0.28, duration: 1 });
      await wait(1.1);
    }
    status(label);
    await moveTo(() => centre(pc.querySelector('.pcard__media') || pc), 1.1);
    await press(pc.querySelector('.pcard__hit'));
    hidePointer();
    status('');
  }

  async function openFirst(f) {
    const card0 = document.querySelector<HTMLElement>(`.pcard[data-family="${f.id}"]:not(.is-hidden)`);
    if (!card0) { hidePointer(); status(''); return; }
    await openProductCard(card0);
  }

  // a product on the catalogue by its number ("8325", "83185"): an exact match first, and one
  // that is showing before one the filters have hidden
  const productCard = (ref) => {
    const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
    const want = norm(ref);
    const refOf = (pc) => { const r = pc.querySelector('.pcard__ref span'); return norm(r?.dataset.raw || r?.textContent); };
    const all = [...document.querySelectorAll<HTMLElement>('.pcard')];
    let hits = all.filter((pc) => refOf(pc) === want);
    if (!hits.length) hits = all.filter((pc) => refOf(pc).startsWith(`${want} `));
    return hits.find((pc) => !pc.classList.contains('is-hidden')) || hits[0] || null;
  };

  // products page: open one product by its number, then say what it is (and offer the quote)
  async function openProduct(ref, { card = null as HTMLElement | null } = {}) {
    const pc = card || productCard(ref);
    if (!pc) { console.warn('[Arifa] product not on this page:', ref); return; }
    showPointer();
    const qvClose = document.querySelector<HTMLElement>('.qv.is-open .qv__close');
    if (qvClose) {
      status(tc('Closing this one…'));
      await moveTo(() => centre(qvClose), 0.9);
      await press(qvClose);
      await wait(0.8);
    }
    // hidden by a search or by the other range (trade / self range): clear those first, so the grid
    // behind the product shows its own family (not "No match")
    const search = document.querySelector<HTMLInputElement>('[data-cat-search]');
    const otherRange = (pc.dataset.range === 'self') !== (document.querySelector('[data-cat-self]')?.getAttribute('aria-pressed') === 'true');
    if (pc.classList.contains('is-hidden') && (search?.value || otherRange)) {
      await scrollToGrid();
      document.dispatchEvent(new CustomEvent('arifa:catalogue-show', { detail: { family: pc.dataset.family, self: pc.dataset.range === 'self' } }));
      await wait(1.1);
    }
    // filtered out by another family: switch the filter to its own
    if (pc.classList.contains('is-hidden')) {
      await scrollToGrid();
      const chip = document.querySelector<HTMLElement>(`.cat-chip[data-family="${pc.dataset.family}"]`);
      if (chip) { status(tc('Filtering to {name}…', { name: fam(pc.dataset.family)?.name || tc('its range') })); await moveTo(() => centre(chip), 1.1); await press(chip); await wait(1.1); }
    }
    await openProductCard(pc, tc('Opening {ref}…', { ref }));
  }

  // anywhere: one product by its number. On the home page that means the catalogue, searched to
  // that number, where the next page opens it (arrive())
  // (`id`: one product exactly, as the backend names it)
  async function showProduct(ref, { id = null as string | null } = {}) {
    if (page === 'products') {
      const card = id ? document.querySelector<HTMLElement>(`.pcard[data-product="${CSS.escape(id)}"]`) : null;
      await openProduct(ref, { card });
      return;
    }
    await flyToDock();
    state.pending = { kind: 'product', ref, id };
    save(state);
    // (the catalogue as it is: no search left in the box, so the grid behind the product isn't "No match")
    const go = () => (window.location.href = lhc('/products'));
    const nav = [...document.querySelectorAll<HTMLAnchorElement>('.nav__links a')].find((a) => a.getAttribute('href') === lhc('/products'));
    showPointer();
    status(tc('Opening the catalogue…'));
    if (visible(nav) && nav.getBoundingClientRect().top >= 0) { await moveTo(() => centre(nav), 1.2); await press(nav, go); } else go();
  }

  async function fillQuote(fill: QuoteFill = {}) {
    // contact page: the enquiry desk takes what we know, and moves on to "who's asking"
    if (page === 'contact') {
      document.dispatchEvent(new CustomEvent('arifa:quote-fill', { detail: fill }));
      await wait(1.2);
      state.pending = null;
      save(state);
      return;
    }
    // (every other page: goQuote takes the visitor to the contact page first; the home page has no
    //  quote form of its own, only the "Start your enquiry" button to the desk)
  }

  async function goQuote(fill) {
    if (page === 'contact') {
      await fillQuote(fill);
      return;
    }
    // any other page: carry what we know to the enquiry desk on the contact page
    state.pending = { kind: 'quote', fill };
    save(state);
    showPointer();
    status(tc('Opening the enquiry desk…'));
    const btn = document.querySelector<HTMLElement>('.nav__right .btn');
    if (visible(btn)) { await moveTo(() => centre(btn), 1.2); await press(btn); } else window.location.href = lhc('/contact');
  }

  // the factory tour: "Walk the floor" (#floor, the film's seven stops; #factory is the press), opened
  // at the chapter the backend names (tour_chapters keys, in the order of the stops on the page)
  const CHAPTERS = ['arrival', 'forming', 'lids', 'foil', 'packing', 'moulding', 'warehouse'];
  async function goFactory(chapter?: string | null) {
    if (page !== 'home') {
      state.pending = { kind: 'factory', chapter: chapter || null };
      save(state);
      window.location.href = lhc('/#floor');
      return;
    }
    await flyToDock();
    const root = document.getElementById('floor');
    if (!root) return;
    const stops = [...root.querySelectorAll<HTMLElement>('.chapter')];
    const i = Math.max(0, CHAPTERS.indexOf(String(chapter || '')));
    // big screens: the section is pinned and the scroll walks the track sideways, so the stop is a point
    // along the pin; phones: the stops are stacked, so it is the stop itself
    const pinned = ScrollTrigger.getAll().find((t) => t.trigger === root && t.pin);
    const to = pinned ? pinned.start + (pinned.end - pinned.start) * (stops.length > 1 ? i / (stops.length - 1) : 0) : i > 0 && stops[i] ? stops[i] : root;
    if (lenis) lenis.scrollTo(to as number | HTMLElement, { duration: 1.6 });
    else if (typeof to === 'number') window.scrollTo({ top: to, behavior: 'smooth' });
    else to.scrollIntoView({ behavior: 'smooth' });
    await wait(1.7);
  }


  // ── one turn: the visitor's words go to the backend; its reply is shown and its actions done ──
  async function handle(text: string, input: 'text' | 'voice' = 'text') {
    text = text.trim();
    if (!text) return;
    if (busy) { queued = { text, input }; return; }
    setBusy(true);
    const picked = pickContact(text); // (sent after the message: see the end of this turn)
    chips([]);
    setVoiceState(liveVoice ? 'listening' : 'thinking');
    lastShown = null;
    if (state.done) barLine(null);
    if (phone() && card.hidden && !orb) showCap(ORB_LABEL.thinking); // (typed in the bar: she answers over the page)
    try {
      // the actions arrive while the reply is still being written: what stays on this page runs at
      // once (the page moves straight away); what leaves it waits until the reply has been shown
      const later: SiteAction[] = [];
      showThinking();
      const out = await brain.reply(text, { input, onAction: (a) => (leavesPage(a) ? later.push(a) : enqueue(a)), onStatus: thinkingStep });
      sendPicked(picked); // the message has reached the backend: now the details it held go to /contact
      showSource();
      // phone, chat closed: her answer shows over the page (beside what she shows, else above the bar)
      if (phone() && card.hidden && !orb && out.say) showCap(tc('Arifa'), out.say, { hideIn: 15000 });
      await say(out.say);
      if (out.whatsapp) whatsapp(out.whatsapp);
      await queue;
      // phone: once she has done it, the chat folds back into the bar, which says what she did; what she
      // showed is outlined on the page. Going to another page, it arrives there folded, with that line
      if (phone() && !later.length) {
        if (!card.hidden) await foldWhenDone(out.say);
        else if (lastShown && !orb) barLine(out.say);
      }
      if (phone() && later.length && !orb && !liveVoice) { barLine(out.say); keepOpen(false); }
      later.forEach(enqueue);
      await queue;
    } finally {
      dropThinking();
      release();
    }
  }
  // phone: the half-screen chat folds back into the bar once this turn has changed the page
  async function foldWhenDone(reply: string) {
    const done = lastShown;
    if (!done || card.hidden || orb || liveVoice) return;
    await wait(env.reduced ? 0 : 0.9); // (a moment to see her answer)
    const input = textBox();
    if (card.hidden || !phone() || input?.value) return; // (closed already, or the visitor is typing again)
    input?.blur();
    barLine(reply);
    card.hidden = true;
    keepOpen(false);
    pointAt(done);
  }
  // the backend can't answer: WhatsApp click-to-chat is the way through (WEBSITE_API.md §4)
  function whatsapp(href: string) {
    const li = document.createElement('li');
    li.className = 'assist__msg assist__msg--bot';
    const a = document.createElement('a');
    a.className = 'assist__wa';
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener';
    pillLabel(a, tc('Chat on WhatsApp'));
    li.appendChild(a);
    log.appendChild(li);
    trim();
    remember('wa', href);
    log.scrollTop = log.scrollHeight;
  }

  // ── the backend's site actions (WEBSITE_API.md §2a): what to show, never how ──
  // Each one is done with the page's own moves (the pointer, the filters, the quick view). They run
  // one after another; a visitor who scrolls or clicks takes over and the rest are dropped.
  const doneActions = new Set<string>(); // (an action id is done once, even if it arrives twice)
  let queue: Promise<void> = Promise.resolve();
  let queueGen = 0;
  let lastShown: SiteAction | null = null; // (what this turn put on the page, to point at once the chat folds)
  function enqueue(a: SiteAction) {
    if (!a?.type) return;
    if (a.id) { if (doneActions.has(a.id)) return; doneActions.add(a.id); }
    const gen = queueGen;
    queue = queue.then(() => (gen === queueGen ? runAction(a) : undefined)).catch((e) => console.warn('[Arifa] action failed:', a.type, e));
  }
  function backendActions(list: SiteAction[] = []) { list.forEach(enqueue); }
  const stopQueue = (e: Event) => { if (!card.contains(e.target as Node) && !(e.target as Element)?.closest?.('.assist-dock, .assist-bar')) queueGen++; };
  ['wheel', 'touchmove', 'pointerdown', 'keydown'].forEach((t) => window.addEventListener(t, stopQueue, { passive: true, capture: true }));

  // where an action lands, in this page's language (the chat's language doesn't matter)
  const landing = (a: SiteAction) => {
    const r = a.resolved;
    const p = r ? (isArPage() ? r.path_ar : r.path_en) : null;
    return p ? (r.anchor && !p.includes('#') ? `${p}#${r.anchor}` : p) : null;
  };
  const samePage = (path: string) => {
    const u = new URL(path, location.href);
    return u.pathname.replace(/\/+$/, '') === location.pathname.replace(/\/+$/, '');
  };
  const pathOfPage = (name: string, section?: string | null) =>
    lhc(name === 'home' ? '/' : `/${name}`) + (section ? `#${section}` : '');
  // (does it take the visitor to another page? then it waits for the reply to be said)
  function leavesPage(a: SiteAction) {
    switch (a.type) {
      case 'show_family': return page !== 'products' && page !== 'home';
      case 'show_product': return a.view === 'page' || page !== 'products';
      case 'navigate': return !samePage(landing(a) || pathOfPage(a.page, a.section));
      case 'factory_tour': return page !== 'home';
      case 'fill_enquiry': return page !== 'contact';
      default: return false;
    }
  }
  async function scrollToSection(id: string) {
    const el = document.getElementById(id);
    if (!el) return;
    lenis?.scrollTo(el, { offset: -70, duration: 1.4 });
    await wait(1.5);
  }
  // the enquiry list takes products by id (the catalogue's own details when this page has them)
  function addToEnquiry(ids: string[] = []) {
    let products: any[] = [];
    try { products = JSON.parse(document.getElementById('catalogue-data')?.textContent || '{}').products || []; } catch { /* none */ }
    ids.forEach((id) => {
      const p = products.find((x) => x.id === id);
      enquiry.add(p ? { id, ref: p.ref, name: p.name, code: p.code, img: p.img, familyName: p.familyName } : { id, ref: id, name: '', code: '', img: null, familyName: '' });
    });
  }
  async function runAction(a: SiteAction) {
    console.info('[Arifa] action:', a.type, a);
    switch (a.type) {
      case 'show_family': {
        const f = fam(a.family);
        if (f) await showFamily(f, { quiet: true });
        else if (landing(a)) window.location.href = landing(a);
        break;
      }
      case 'show_product': {
        if (a.view === 'page') { window.location.href = landing(a) || lhc(`/products/${a.product_id}`); break; }
        await showProduct(a.product_id, { id: a.product_id });
        break;
      }
      case 'navigate': {
        const to = landing(a) || pathOfPage(a.page, a.section);
        if (samePage(to)) { const id = a.section || new URL(to, location.href).hash.slice(1); if (id) await scrollToSection(id); }
        else window.location.href = to;
        break;
      }
      case 'scroll_to': await scrollToSection(a.section); break;
      case 'factory_tour': await goFactory(a.chapter); break;
      case 'add_to_enquiry': addToEnquiry(a.product_ids); break;
      case 'fill_enquiry': {
        const f = a.fill || {};
        const families: string[] = Array.isArray(f.family) ? f.family : f.family ? [f.family] : [];
        await goQuote({ ...f, family: families[0], families, notes: f.message || f.detail } as QuoteFill);
        break;
      }
      // #176 (16 Dec): no contact card any more: the backend no longer sends `ask_contact` (an old one is ignored);
      // the assistant asks in her own words and the backend reads the answer from the chat
    }
    if (['show_family', 'show_product', 'navigate', 'scroll_to', 'factory_tour', 'add_to_enquiry'].includes(a.type)) lastShown = a;
    pointAt(a);
  }
  // what she talks about after an action: the product's card or its quick view, the first card of a
  // family, the heading of a section. Her words then show beside it (placeCap)
  function pointAt(a: SiteAction) {
    const shown = (el: Element | null) => (el && (el as HTMLElement).offsetParent !== null ? el as HTMLElement : null);
    const heading = (id?: string | null) => { const s = id ? document.getElementById(id) : null; return shown(s?.querySelector('h1, h2') || s); };
    let el: HTMLElement | null = null;
    switch (a.type) {
      case 'show_product':
        el = shown(document.querySelector('.qv.is-open [data-qv-panel]')) || shown(document.querySelector(`.pcard[data-product="${CSS.escape(a.product_id)}"]`));
        break;
      case 'show_family':
        el = shown([...document.querySelectorAll<HTMLElement>('.pcard')].find((c) => !c.hidden && c.offsetParent !== null) || null);
        break;
      case 'navigate': case 'scroll_to': el = heading(a.section); break;
      case 'factory_tour': el = heading('floor'); break;
      case 'add_to_enquiry': el = shown(document.querySelector('.tray')); break;
    }
    if (!el || !(orb || card.hidden)) return; // (with the text box open, she says it there)
    // bring it fully into view first (clear of the header and the catalogue's filter bar)
    const r = el.getBoundingClientRect();
    if (r.top < 200 || r.bottom > innerHeight - 40) lenis?.scrollTo(el, { offset: -210, duration: 1 });
    focusOn(el);
  }

  // the contact card in the chat: name, phone, email and two separate, unticked consents
  // (POST /v1/public/sessions/{id}/contact). The words next to the ticks go with it as proof.
  // ── contact details from the conversation (no form): what the visitor types or says that is a name,
  // a phone, an email or a company goes to POST /sessions/{id}/contact (src/assistant/contactCapture.ts).
  // Each detail is sent once; the opt-ins stay false (consent is never assumed from chat) ──
  let expecting: Expecting = {};
  // her line asks for something ("May I have your name and number?"): the next answer is read with that in mind
  function noteAsk(line: string) {
    const asked = askedFor(line || '');
    (Object.keys(asked) as (keyof Expecting)[]).forEach((k) => { if (asked[k]) expecting[k] = true; });
  }
  // read what the visitor said now (while her last question still counts) …
  function pickContact(text: string): ContactFields {
    const found = extractContact(text, expecting);
    expecting = {};
    return found;
  }
  // … and send it once the message itself has gone to the backend (messages first, then contact)
  function captureContact(text: string) { sendPicked(pickContact(text)); }
  function sendPicked(found: ContactFields) {
    const known = (state.contact || {}) as ContactFields;
    const fresh = (Object.keys(found) as (keyof ContactFields)[]).filter((k) => found[k] && found[k] !== known[k]);
    if (!fresh.length || !apiEnabled()) return;
    const all = { ...known, ...found };
    state.contact = all;
    save(state);
    sendContact({ ...all, whatsapp_opt_in: false, email_opt_in: false }).catch((e) =>
      console.warn('[Arifa] contact details not saved:', e instanceof ApiError ? `${e.status} ${e.reason || ''}` : e));
  }

  // a short message from the assistant after a visitor event (src/assistant/nudges.ts)
  async function nudge(out: EventOut) {
    if (busy) return; // (never over a turn in progress)
    if (card.hidden) {
      // the text box is closed: she says it over the page, beside the leaf (the chat keeps the line)
      if (!isDocked()) { dock.hidden = false; state.docked = true; save(state); }
      backendActions(out.actions);
      if (out.reply) {
        bubble('bot', out.reply);
        remember('bot', out.reply);
        if (phone()) barLine(out.reply, 'note'); // (phone: in the bar)
        else showCap(tc('Arifa'), out.reply, { hideIn: 12000 });
      }
      return;
    }
    if (out.reply) await say(out.reply);
    backendActions(out.actions);
  }
  // no visitor events while she is answering or while a voice call is on (FRONTEND_GUIDE step 5)
  initNudges({
    show: nudge,
    quiet: () => busy || !!liveVoice,
    // #233: the greeting waits for a visitor who has not written, and pauses while they type
    hasWritten: () => (state.log || []).some((line) => line.who === 'you'),
    typing: () => {
      const el = document.activeElement as HTMLInputElement | null;
      return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') && !!el.value?.trim();
    },
  });
  // #299 (16 Dec): opened from a "continue the chat" link: the chat continues as that buyer, on their deal
  let welcomedBack = false; // (the home hero's hello must not clear it: opening())
  if (hasContinueLink()) {
    void continueFromLink().then((continued) => {
      if (!continued) return;
      welcomedBack = true;
      openCard(true);
      const welcome = tc('Welcome back! How can I help you today?');
      void say(welcome);
    });
  }
  // the enquiry desk was sent with a chat open: the backend's follow-up question goes in the chat,
  // and the chat stays open (FRONTEND_GUIDE step 4, #85)
  document.addEventListener('arifa:assistant-reply', (e) => {
    const reply = (e as CustomEvent<{ reply?: string | null }>).detail?.reply;
    if (reply) nudge({ reply, actions: [] });
  });
  // during a call, the agent hears where the visitor is when they open or close a product
  ['arifa:product-open', 'arifa:product-close'].forEach((ev) => document.addEventListener(ev, () => liveVoice?.sendContext()));

  function release() {
    setBusy(false);
    setVoiceState(liveVoice ? 'listening' : 'off');
    if (queued) { const q = queued; queued = null; handle(q.text, q.input); }
  }

  // ── voice: a live call with the backend's voice agent. The mic tap is the visitor's consent to talk
  // (the backend's "Enter the factory"); the agent plays the recording notice itself ──
  const shown = (text) => {
    const li = bubble('bot', '');
    const cap = caption(li, text, pace(text));
    remember('bot', text);
    noteAsk(text);
    cap.tween.then(() => cap.finish());
  };
  // a call carries on across pages: while one is on, the next page rejoins it by itself
  // (state.voice; a refresh or the visitor ending the call clears it)
  let leaving = false; // (the page is going: the room dropping now is not the call ending)
  ['pagehide', 'beforeunload'].forEach((ev) => window.addEventListener(ev, () => { leaving = true; }));
  const rememberCall = (on: boolean) => { if (!!state.voice !== on) { state.voice = on; save(state); } };
  let needTap = false;

  async function toggleVoice({ rejoin = false } = {}) {
    // the browser held the agent's voice back on a rejoined page: this tap plays it
    if (liveVoice && needTap) { await liveVoice.resume(); return; }
    if (liveVoice) { const v = liveVoice; liveVoice = null; rememberCall(false); await v.stop(); setVoiceState('off'); return; }
    if (!orb) keepOpen(true); // (the orb talks in the corner: no text box to keep open)
    // "voice_available: false" only means no voice when the session was started for voice: a session the
    // visitor began by typing comes back false too, and this tap is the consent (voiceRoom renews it with
    // voice and asks; the backend's 422 text_only is the real "no voice")
    const s = currentSession();
    if (!apiEnabled() || (s?.voice_consent && s.voice_available === false)) { rememberCall(false); setVoiceState('unavailable'); return; }
    setVoiceState(rejoin ? 'rejoining' : 'connecting');
    try {
      brain.setVoiceConsent(true);
      const { startLiveVoice } = await import('@/assistant/liveVoice');
      liveVoice = await startLiveVoice(isArPage() ? 'ar' : 'en', {
        onState: (st) => {
          if (st !== 'off') { if (!needTap) setVoiceState(st); return; }
          liveVoice = null;
          if (!leaving) rememberCall(false); // (ended for real, not by moving to another page)
          setVoiceState('off');
          if (orb && !leaving) orbOff();
        },
        onNeedTap: (needed) => { needTap = needed; if (needed) setVoiceState('tap'); else setVoiceState('listening'); },
        onLine: (text, me) => { if (me) { bubble('you', text); captureContact(text); } else shown(text); if (orb) showCap(me ? tc('You') : ORB_LABEL.speaking, text); },
        onLevel: (v) => { const x = v.toFixed(3); card.style.setProperty('--lvl', x); dock.style.setProperty('--lvl', x); bar?.style.setProperty('--lvl', x); },
        onAction: (a) => enqueue(a), // (the agent's site actions during the call)
      });
      rememberCall(true);
      tag.textContent = tc('Live AI');
    } catch (e) {
      console.warn('[Arifa] live voice unavailable:', e instanceof ApiError ? `${e.status} ${e.reason || ''}` : e);
      liveVoice = null;
      rememberCall(false);
      setVoiceState('unavailable');
    }
  }
  mic.addEventListener('click', () => { micTap(); });

  // ── the orb: the mic in the chat, tapped. The chat folds into the leaf, which swirls in our greens
  // while she listens and speaks; what is said shows beside it. A tap on the leaf ends the call and
  // brings the chat back, with what was said in it. ──
  const remember_orb = (on: boolean) => { if (!!state.orb !== on) { state.orb = on; save(state); } };
  async function orbOn({ rejoin = false } = {}) {
    orb = true;
    remember_orb(true);
    dock.hidden = false;
    dock.classList.add('is-voice');
    showCap(ORB_LABEL[rejoin ? 'rejoining' : 'connecting']);
    if (!liveVoice) await toggleVoice({ rejoin });
    // no voice here (no backend, Sinhala, a mic refused): say so, and give the chat back to type in
    if (!liveVoice && orb) {
      dock.classList.remove('is-voice');
      orb = false;
      remember_orb(false);
      setVoiceState('unavailable');
      // phone: the mic is in the bar, so the bar says so for a moment; the chat stays closed (its arrow opens it)
      if (phone()) {
        hideCap();
        const note = ORB_LABEL.unavailable;
        barLine(note, 'note');
        setTimeout(() => { if (state.done?.text === note) barLine(null); }, 5000);
        return;
      }
      if (card.hidden) openText();
    }
  }
  function orbOff({ endCall = false } = {}) {
    orb = false;
    remember_orb(false);
    dock.classList.remove('is-voice');
    hideCap();
    if (endCall && liveVoice) { const v = liveVoice; liveVoice = null; rememberCall(false); v.stop(); setVoiceState('off'); }
  }
  // the mic in the chat: the chat folds away and the orb (her listening animation) starts the call;
  // tapped while a call is on, it ends the call
  function micTap() {
    if (liveVoice && needTap) { liveVoice.resume(); return; } // (the browser held her voice back: this tap plays it)
    if (liveVoice) { orbOff({ endCall: true }); return; }
    card.hidden = true;
    keepOpen(false);
    orbOn();
  }
  // a tap on the leaf: the chat opens (or closes). While the orb is on, the tap ends the call and the
  // chat comes back with the conversation in it
  function tapLeaf() {
    if (liveVoice && needTap) { liveVoice.resume(); return; }
    if (orb) { orbOff({ endCall: true }); if (card.hidden) openText(); return; }
    openText();
  }
  // the chat (text box): open it, or close it when it is open
  function openText(focus = true) {
    if (orb) { orb = false; remember_orb(false); dock.classList.remove('is-voice'); hideCap(); }
    if (!card.hidden) { card.hidden = true; keepOpen(false); return; }
    hideCap();
    keepOpen(true);
    openCard(true);
    if (!phone()) gsap.from(card, { opacity: 0, y: 14, duration: 0.45, ease: 'expo.out' }); // (phone: it slides up, assistant.css)
    if (!log.children.length) { bubble('bot', greeting); restoreChips(); }
    log.scrollTop = log.scrollHeight;
    if (focus) textBox()?.focus({ preventScroll: true });
  }
  capEl?.querySelector<HTMLElement>('[data-assist-cap-open]')?.addEventListener('click', () => { if (card.hidden) openText(); });
  initDock(dock, {
    onTap: tapLeaf,
    onMove: () => { if (!card.hidden && card.classList.contains('is-docked')) placeNearDock(); placeCap(); },
  });
  window.addEventListener('resize', () => { placeCap(); if (!card.hidden && card.classList.contains('is-docked')) placeNearDock(); });
  // the first time the leaf shows, it says what it does (once per visitor)
  const hintOnce = () => {
    if (dock.hidden || !card.hidden || orb || phone()) return; // (phone: the bar says what it does)
    try { if (localStorage.getItem(HINT)) return; localStorage.setItem(HINT, '1'); } catch { return; }
    setTimeout(() => { if (!orb && card.hidden) showCap(tc('Tap to chat · use the mic to talk'), '', { hideIn: 5000 }); }, 900);
  };
  new MutationObserver(hintOnce).observe(dock, { attributes: true, attributeFilter: ['hidden'] });

  // ── phone: the bar. It shows when the leaf would, swirls when the leaf would (the orb), and opens the
  // chat: its words (with the keyboard) or its arrow (without). The chat folds back with its own arrow,
  // ✕, or a swipe down from its top edge ──
  if (bar) {
    // the bar is a text box of its own: tapping it opens only the keyboard, and what's typed is a turn
    // (the chat stays closed; her answer shows over the page)
    const barForm = bar.querySelector<HTMLFormElement>('[data-assist-bar-form]');
    const barInput = barForm.querySelector<HTMLInputElement>('input');
    const typing = () => bar.classList.toggle('has-text', !!barInput.value.trim());
    barInput.addEventListener('input', typing);
    barForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = barInput.value.trim();
      if (!text) return;
      barInput.value = '';
      typing();
      barInput.blur(); // (the keyboard goes down, so the page and her answer are in view)
      bubble('you', text);
      keepOpen(false); // (typed in the bar: the next page doesn't open the chat by itself)
      if (liveVoice) { liveVoice.sendText(text); captureContact(text); return; }
      handle(text, 'text');
    });
    // the arrow: the whole conversation (anything half-typed in the bar goes with it)
    bar.querySelector<HTMLElement>('[data-assist-bar-up]').addEventListener('click', () => {
      if (orb) { tapLeaf(); return; }
      if (!card.hidden) return;
      const half = barInput.value;
      barInput.value = '';
      typing();
      openText(!!half);
      if (half) textBox().value = half;
    });
    barMic.addEventListener('click', () => { micTap(); });
    const syncBar = () => {
      bar.hidden = dock.hidden;
      bar.classList.toggle('is-voice', dock.classList.contains('is-voice'));
      document.documentElement.classList.toggle('has-abar', !dock.hidden);
    };
    new MutationObserver(syncBar).observe(dock, { attributes: true, attributeFilter: ['hidden', 'class'] });
    syncBar();
    if (state.done?.text) barLine(state.done.text, state.done.kind);
  }
  const fold = () => { card.hidden = true; keepOpen(false); };

  // ── the chat's three sizes (17 Dec), never dragged, the choice kept from page to page (state.view):
  //    card   the small card above the leaf (the last two lines);
  //    window ⤢ its own chat window above the leaf, the whole conversation scrolling;
  //    side   ◫ a full-height panel down the right of the page, like a browser's side panel.
  // The two header buttons switch to their view and back to the card; Esc goes back to the card. ──
  type View = 'card' | 'window' | 'side';
  const expandBtn = card.querySelector<HTMLButtonElement>('[data-assist-expand]');
  const sideBtn = card.querySelector<HTMLButtonElement>('[data-assist-side]');
  let view: View = 'card';
  // (side panel: the leaf and her notes over the page step aside while the panel is open)
  // (a wide screen: the side panel is its own column and the page moves left of it, assistant.css; the page's
  //  scroll effects, pinned sections and 3D scenes then measure themselves again for the narrower page)
  const syncSide = () => {
    const html = document.documentElement;
    const on = view === 'side' && !card.hidden;
    if (html.classList.contains('assist-side') === on) return;
    html.classList.toggle('assist-side', on);
    requestAnimationFrame(() => { window.dispatchEvent(new Event('resize')); ScrollTrigger.refresh(); });
  };
  new MutationObserver(syncSide).observe(card, { attributes: true, attributeFilter: ['hidden'] });
  function setView(next: View, { animate = true } = {}) {
    view = next;
    card.classList.toggle('is-expanded', next === 'window');
    card.classList.toggle('is-side', next === 'side');
    expandBtn?.setAttribute('aria-pressed', String(next === 'window'));
    // (what each button does from here, in its label and in the tip on hover: from the side panel the ⤢
    // button opens the chat as a window, which is not "Expand")
    const expandSays = next === 'window' ? ['Make the chat smaller', 'Make smaller'] : next === 'side' ? ['Open the chat as a window', 'Open as a window'] : ['Expand the chat', 'Expand'];
    const sideSays = next === 'side' ? ['Close the side panel', 'Close side panel'] : ['Open the chat as a side panel', 'Side panel'];
    expandBtn?.setAttribute('aria-label', tc(expandSays[0]));
    if (expandBtn) expandBtn.title = tc(expandSays[1]);
    sideBtn?.setAttribute('aria-pressed', String(next === 'side'));
    sideBtn?.setAttribute('aria-label', tc(sideSays[0]));
    if (sideBtn) sideBtn.title = tc(sideSays[1]);
    if (state.view !== next) { state.view = next; delete state.expanded; save(state); }
    syncSide();
    if (animate && !env.reduced && !card.hidden) {
      gsap.fromTo(card, next === 'side' ? { opacity: 0.4, x: 40 } : { opacity: 0.6, scale: 0.97 }, { opacity: 1, x: 0, scale: 1, duration: 0.4, ease: 'expo.out', clearProps: 'opacity,transform,scale' });
    }
    requestAnimationFrame(() => { log.scrollTop = log.scrollHeight; });
  }
  const switchTo = (target: View) => {
    const next: View = view === target ? 'card' : target;
    if (next !== 'card' && !card.classList.contains('is-docked')) openCard(true); // (from beside the home hero: to its corner)
    card.classList.remove('is-invite', 'is-away');
    keepOpen(true);
    setView(next);
    textBox()?.focus({ preventScroll: true });
  };
  expandBtn?.addEventListener('click', () => switchTo('window'));
  sideBtn?.addEventListener('click', () => switchTo('side'));
  // ── the history (21 Dec): her past conversations in this browser (90 days), to open one again and carry on,
  // or start a new one. src/assistant/history.ts keeps them; the panel takes the place of the conversation ──
  const histBtn = card.querySelector<HTMLButtonElement>('[data-assist-hist]');
  const histBox = card.querySelector<HTMLElement>('[data-assist-history]');
  const when = (ms: number) => {
    const d = new Date(ms), now = new Date();
    const time = d.toLocaleTimeString(pageLang(), { hour: '2-digit', minute: '2-digit' });
    const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const ago = Math.round((day(now) - day(d)) / 86_400_000);
    if (ago === 0) return `${tc('Today')}, ${time}`;
    if (ago === 1) return `${tc('Yesterday')}, ${time}`;
    return d.toLocaleDateString(pageLang(), { day: 'numeric', month: 'short', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) }) + `, ${time}`;
  };
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string) => {
    const e = document.createElement(tag); e.className = cls; if (text != null) e.textContent = text; return e;
  };
  function renderHistory() {
    if (!histBox) return;
    const head = make('div', 'assist__hist-head');
    head.append(make('p', 'assist__hist-title', tc('Your conversations')));
    const fresh = make('button', 'assist__hist-new');
    pillLabel(fresh, tc('New chat'));
    fresh.type = 'button';
    fresh.addEventListener('click', newChat);
    head.append(fresh);
    const chats = listChats();
    const body = chats.length ? make('ul', 'assist__hist-list') : make('p', 'assist__hist-empty', tc('No earlier conversations yet. Once you chat with Arifa, your conversations show here.'));
    chats.forEach((c) => {
      const li = make('li', 'assist__hist-row');
      const open = make('button', 'assist__hist-item');
      open.type = 'button';
      const here = c.id === state.chatId;
      if (here) open.setAttribute('aria-current', 'true');
      const says = c.log.filter((l) => l.who !== 'wa').length;
      open.append(make('span', 'assist__hist-name', chatTitle(c)), make('span', 'assist__hist-meta', `${when(c.updated)} · ${says} ${tc(says === 1 ? 'message' : 'messages')}`));
      if (here) open.append(make('span', 'assist__hist-now', tc('Current')));
      open.addEventListener('click', () => resumeChat(c.id));
      const del = make('button', 'assist__hist-del');
      del.type = 'button';
      del.setAttribute('aria-label', tc('Delete this conversation'));
      del.title = tc('Delete');
      del.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>';
      del.addEventListener('click', () => {
        removeChat(c.id);
        if (c.id === state.chatId) { delete state.chatId; save(state); }
        renderHistory();
        histBox.querySelector<HTMLElement>('.assist__hist-item, .assist__hist-new')?.focus();
      });
      li.append(open, del);
      body.append(li);
    });
    histBox.replaceChildren(head, body, make('p', 'assist__hist-foot', tc('Kept in this browser for 90 days.')));
  }
  function showHistory(on: boolean) {
    if (!histBox || !histBtn) return;
    if (on && view === 'card' && !phone()) setView('window'); // (the small card has no room for the list)
    card.classList.toggle('is-history', on);
    histBox.hidden = !on;
    histBtn.setAttribute('aria-pressed', String(on));
    histBtn.setAttribute('aria-label', tc(on ? 'Back to the conversation' : 'Your past conversations'));
    if (on) { renderHistory(); histBox.querySelector<HTMLElement>('.assist__hist-item, .assist__hist-new')?.focus({ preventScroll: true }); }
    else { log.scrollTop = log.scrollHeight; textBox()?.focus({ preventScroll: true }); }
  }
  // a line that isn't part of the conversation: where an earlier one picks up again
  const divider = (text: string) => { const li = make('li', 'assist__divider'); li.append(make('span', '', text)); log.appendChild(li); };
  function resumeChat(id: string) {
    if (busy || liveVoice) return; // (never in the middle of an answer or a call)
    const c = getChat(id);
    if (!c) { renderHistory(); return; }
    if (c.id !== state.chatId) {
      Object.assign(state, { chatId: c.id, chatStarted: c.started, log: c.log.slice(-LOG_KEEP), contact: {}, done: null });
      save(state);
      switchSession(c.session || null); // (renewed on the next message if the backend still can: up to 24 h past expiry)
      log.replaceChildren(...state.log.map((m: Line) => savedLine(m)));
      if (Date.now() - c.updated > 30 * 60_000) divider(`${tc('Continued')} · ${when(Date.now())}`);
      chips([]);
      restoreChips();
      keepOpen(true);
    }
    showHistory(false);
  }
  function newChat() {
    if (busy || liveVoice) return;
    Object.assign(state, { chatId: newChatId(), chatStarted: Date.now(), log: [], contact: {}, done: null });
    save(state);
    switchSession(null); // (a new conversation on a new session; the last one stays in the history)
    log.replaceChildren();
    bubble('bot', greeting);
    chips(SUGGEST);
    keepOpen(true);
    showHistory(false);
  }
  histBtn?.addEventListener('click', () => showHistory(histBox?.hidden !== false));
  card.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && histBox && !histBox.hidden) { e.preventDefault(); showHistory(false); histBtn?.focus(); return; }
    if (e.key === 'Escape' && view !== 'card') { e.preventDefault(); const was = view; setView('card'); (was === 'side' ? sideBtn : expandBtn)?.focus(); }
  });
  setView((state.view as View) || (state.expanded ? 'window' : 'card'), { animate: false });
  card.querySelector<HTMLElement>('[data-assist-min]')?.addEventListener('click', fold);
  let drag: { y: number; dy: number } | null = null;
  card.addEventListener('touchstart', (e) => {
    if (!phone() || (e.target as Element).closest('button, input, a, .assist__log')) return;
    drag = { y: e.touches[0].clientY, dy: 0 };
    card.classList.add('is-dragging');
  }, { passive: true });
  card.addEventListener('touchmove', (e) => {
    if (!drag) return;
    drag.dy = Math.max(0, e.touches[0].clientY - drag.y);
    card.style.translate = `0 ${drag.dy}px`;
  }, { passive: true });
  const dragEnd = () => {
    if (!drag) return;
    const far = drag.dy > 70;
    drag = null;
    card.classList.remove('is-dragging');
    if (far) fold(); // (it carries on down from where the finger left it)
    card.style.translate = '';
  };
  card.addEventListener('touchend', dragEnd);
  card.addEventListener('touchcancel', dragEnd);
  // the phone's keyboard: the bar and the sheet ride up on it (phones lay the keyboard over fixed things)
  const vv = window.visualViewport;
  const onKeyboard = () => {
    if (!vv) return;
    const kb = phone() ? Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop)) : 0;
    document.documentElement.style.setProperty('--kb', `${kb}px`);
    document.documentElement.classList.toggle('kb-open', kb > 40);
  };
  vv?.addEventListener('resize', onKeyboard);
  vv?.addEventListener('scroll', onKeyboard);
  // ✕ closes her: a call that is on ends with her

  // the text box: what's typed is a turn. During a call it goes into the call (kx.chat.in), so voice
  // and text stay one conversation
  const typeForm = card.querySelector<HTMLFormElement>('[data-assist-type]');
  // (#3, 21 Dec: a long message stays in view as it's typed: the box grows to five lines, then scrolls;
  // Enter sends, Shift+Enter starts a new line)
  const fitBox = () => {
    const box = textBox();
    if (!box) return;
    box.style.height = 'auto';
    const h = Math.min(box.scrollHeight, 132);
    box.style.height = `${h}px`;
    box.style.overflowY = box.scrollHeight > 132 ? 'auto' : 'hidden';
    typeForm?.classList.toggle('is-tall', h > 46);
  };
  textBox()?.addEventListener('input', fitBox);
  textBox()?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); typeForm?.requestSubmit(); }
  });
  // (what they were typing on the last page, if her answer took them here)
  if (state.draft && textBox()) { textBox().value = state.draft; fitBox(); }
  if (state.draft) { state.draft = ''; save(state); }
  typeForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    const input = textBox();
    const text = input.value.trim();
    if (!text) return;
    if (busy && !liveVoice) { card.classList.remove('is-nudge'); void card.offsetWidth; card.classList.add('is-nudge'); return; } // (#6: it waits in the box)
    input.value = '';
    fitBox();
    bubble('you', text);
    if (liveVoice) { liveVoice.sendText(text); captureContact(text); return; }
    handle(text, 'text');
  });

  card.querySelector<HTMLElement>('[data-assist-close]').addEventListener('click', () => {
    keepOpen(false); // (only ✕ closes her for good: the next page starts with her docked)
    if (liveVoice) { const v = liveVoice; liveVoice = null; rememberCall(false); v.stop(); setVoiceState('off'); }
    if (phone()) card.hidden = true; // (it slides down, assistant.css)
    else gsap.to(card, { opacity: 0, y: 12, duration: 0.3, ease: 'power2.in', onComplete: () => { card.hidden = true; gsap.set(card, { clearProps: 'opacity,transform' }); } });
    if (!isDocked()) { dock.hidden = false; state.docked = true; save(state); gsap.from(leafBox, { scale: 0, duration: 0.6, ease: 'back.out(2)' }); }
  });
  // the greeting card belongs to the hero: it steps aside once you scroll on
  window.addEventListener('scroll', () => {
    if (!card.hidden && !card.classList.contains('is-docked')) card.classList.toggle('is-away', window.scrollY > innerHeight * 0.35);
    // on a phone the hello card would cover a third of the screen: once the visitor scrolls on without
    // answering it, it folds back into the leaf (tap the leaf to open it again). A conversation stays open.
    if (env.small && !card.hidden && card.classList.contains('is-invite') && !state.open && window.scrollY > innerHeight * 0.5) {
      card.classList.remove('is-invite');
      gsap.to(card, { opacity: 0, y: 12, duration: 0.3, ease: 'power2.in', onComplete: () => { card.hidden = true; gsap.set(card, { clearProps: 'opacity,transform' }); } });
    }
  }, { passive: true });
  window.addEventListener('resize', () => { if (!card.hidden && !card.classList.contains('is-docked') && hero) placeBesideHub(); });

  setVoiceState('off');
  if (state.docked) dock.hidden = false;

  // a refresh (the visitor reloaded this page) keeps the conversation: the same lines come back, open
  // if she was open, and she does not greet the visitor again. Only what was mid-way stops: an action
  // carrying on from the last page, and a call (the browser needs a new tap before the mic opens again).
  // (the backend conversation carries on too, so a refresh doesn't use up one of the visitor's sessions)
  const navType = (performance.getEntriesByType?.('navigation')?.[0] as PerformanceNavigationTiming | undefined)?.type;
  if (navType === 'reload') {
    Object.assign(state, { pending: null, voice: false, orb: false });
    save(state);
  }

  // a saved line of the conversation, drawn as it was (already said: shown lit, not captioned again)
  function savedLine(m: Line): HTMLLIElement {
    const li = document.createElement('li');
    li.className = `assist__msg assist__msg--${m.who === 'you' ? 'you' : 'bot'}`;
    if (m.who === 'wa') {
      const a = document.createElement('a');
      Object.assign(a, { className: 'assist__wa', href: m.text, target: '_blank', rel: 'noopener' });
      pillLabel(a, tc('Chat on WhatsApp'));
      li.appendChild(a);
    } else if (m.who === 'bot') richInto(li, m.text, rich).forEach((w) => w.classList.add('on'));
    else youInto(li, m.text, rich);
    return li;
  }
  // #4 (21 Dec): the visitor refreshes the page: she starts afresh too (closed, a new conversation on a new
  // session). The one they were having stays in the history (90 days), to open again and carry on.
  if (navType === 'reload' && (state.log || []).some((m: Line) => m.who === 'you')) {
    Object.assign(state, { log: [], open: false, contact: {}, done: null, draft: '', chatId: newChatId(), chatStarted: Date.now() });
    save(state);
    switchSession(null);
  }
  // the conversation so far goes back on screen (a new page or a refresh), so opening her again shows
  // it instead of a fresh hello; she opens by herself only if the visitor was talking to her
  const hasLog = (state.log || []).length > 0;
  // (already back on screen: the early restore in AssistantPanel.tsx drew it, as it was, before the page showed)
  const early = card.dataset.early === '1' && log.children.length > 0;
  if (hasLog) {
    dock.hidden = false;
    state.docked = true;
    if (!early) log.replaceChildren();
    if (!early) (state.log || []).forEach((m: Line) => log.appendChild(savedLine(m)));
  }
  if (state.open) {
    dock.hidden = false;
    state.docked = true;
    openCard(true);
    log.scrollTop = log.scrollHeight;
  }
  // leaving the page with the chat open: keep it as it looks now, so the next page can put it back before
  // it is first drawn (AssistantPanel.tsx), and the page change doesn't look like a reload of the chat
  window.addEventListener('pagehide', () => {
    try { state.draft = textBox()?.value || ''; save(state); } catch { /* private mode */ }
    try {
      if (card.hidden || phone() || !state.open) { sessionStorage.removeItem('arifa-assist-view'); return; }
      const copy = log.cloneNode(true) as HTMLElement;
      copy.querySelectorAll('.assist__thinking').forEach((el) => el.remove());
      copy.querySelectorAll<HTMLElement>('[style]').forEach((el) => el.removeAttribute('style')); // (no half-run animations)
      copy.querySelectorAll('.w').forEach((el) => el.classList.add('on'));
      sessionStorage.setItem('arifa-assist-view', JSON.stringify({ n: (state.log || []).length, html: copy.innerHTML }));
    } catch { /* private mode */ }
  });

  // a call was on when the visitor (or her action) moved to this page: rejoin it, once the page has settled
  if (state.voice && apiEnabled() && state.orb) {
    dock.hidden = false;
    setTimeout(() => { if (!liveVoice) orbOn({ rejoin: true }); }, 400);
  } else if (state.voice && apiEnabled()) {
    state.open = true;
    openCard(true);
    dock.hidden = false;
    setTimeout(() => { if (!liveVoice) toggleVoice({ rejoin: true }); }, 400);
  }
  // the header tag: "Live AI" once the backend has answered, "Offline" when it can't be reached
  const tag = card.querySelector<HTMLElement>('.assist__name .mono');
  function showSource() { tag.textContent = tc(brain.online() ? 'Live AI' : 'Offline'); card.dataset.conn = brain.online() ? 'online' : 'offline'; }
  tag.textContent = tc(apiEnabled() ? 'Live AI' : 'Offline');
  card.dataset.conn = apiEnabled() ? 'online' : 'offline';

  const api = {
    // (kept for the pages' start scripts)
    handoff(familyId) {
      state.pending = { kind: 'family', id: familyId, quiet: true };
      state.docked = true;
      save(state);
    },
    // any page: the leaf waits in its dock
    async start({ quiet = false } = {}) {
      dock.hidden = false;
      if (quiet || state.docked) return;
    },
    // home, once the hero has formed: the leaf docks, and the card says hello (no conversation of
    // its own: the first word is the visitor's)
    async opening(heroApi) {
      if (heroApi) hero = heroApi;
      if (state.pending) return; // (arrive() is carrying on from another page)
      if (welcomedBack || hasContinueLink()) { dock.hidden = false; return; } // (#299: "Welcome back" is the hello)
      if (dock.hidden) { dock.hidden = false; if (!env.reduced) gsap.from(leafBox, { scale: 0, duration: 0.7, ease: 'back.out(2)' }); }
      if (state.docked || (performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined)?.type === 'back_forward') return;
      await wait(0.5);
      // a phone has no room for the hello card beside the hero: the leaf waits in the corner and the
      // card (with the same greeting) opens when it is tapped
      if (env.small) { state.docked = true; save(state); return; }
      log.replaceChildren();
      openCard(true);
      card.classList.add('is-invite');
      gsap.from(card, { opacity: 0, y: 14, duration: 0.6, ease: 'expo.out' });
      bubble('bot', greeting);
      chips(SUGGEST);
      state.docked = true;
      save(state);
    },
    // any page: carry on what an action on the last page started (a family, a product, the enquiry desk)
    async arrive() {
      const p = state.pending;
      if (!p) return;
      dock.hidden = false;
      setBusy(true);
      try {
        if (p.kind === 'family' && page === 'products' && fam(p.id)) {
          // (the filter is on from the address; nothing more to do)
        } else if (p.kind === 'product' && page === 'products') {
          const pc = p.id ? document.querySelector<HTMLElement>(`.pcard[data-product="${CSS.escape(p.id)}"]`) : null;
          await openProduct(p.ref, { card: pc });
        } else if (p.kind === 'factory' && page === 'home') {
          await wait(0.6);
          await goFactory(p.chapter);
        } else if (p.kind === 'quote' && page === 'contact') {
          await fillQuote(p.fill);
        }
      } finally {
        state.pending = null;
        save(state);
        release();
      }
    },
  };
  (card as HTMLElement & { __arifa?: AssistApi }).__arifa = api;
  return api;
}
