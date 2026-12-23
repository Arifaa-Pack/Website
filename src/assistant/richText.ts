/*
  Her replies, laid out to be read at a glance (21 Dec). The backend sends plain text (WEBSITE_API.md §3:
  "show reply as plain text, it may contain line breaks"); this turns that text into:

    · paragraphs (a blank line between them), and lines kept as lines
    · lists: lines starting "- ", "• ", "* " or "1. "
    · a details card: two or more "Label: value" lines ("Name: Sara", "Phone: +971 …", "Delivery: Madurai")
    · her question to the visitor, when the reply ends with one, set apart so it's clear what to answer
    · inside the text: an order or enquiry reference (D-2026-00015, W-3F9A2C), a product number (83120: a link
      to its page), a date (2026-12-25 → Fri, 25 Dec 2026), a price, a phone number, an e-mail, **bold**, a link

  Nothing is added or reworded: every word of the reply is there, in its order. Each word (or each item, a
  reference, a date) is one `.w` span, so the reply can still light up word by word (assistant.ts caption()).

  The visitor's own line (youInto): the text as written, phone and e-mail picked out, and under it the
  contact details found in it, as a small card ("Shared with Arifa").
*/
import { extractContact } from './contactCapture';

export type RichDeps = {
  /** a URL in her reply: a button (WhatsApp, Telegram) or a link */
  link: (url: string) => HTMLElement;
  /** a product number → its page and name (#product-refs), or null when it isn't one of ours */
  product: (ref: string) => { href: string; name: string; pack?: string } | null;
  /** 'en-GB' / 'ar-AE': how dates are written */
  lang: string;
  /** label words, in the page's language */
  t: (s: string) => string;
};

const BULLET = /^\s*(?:[-•*–·]|(\d{1,2})[.)])\s+(.+)$/;
const URL_LINE = /^\s*https?:\/\/\S+\s*$/;
// "Label: value": a short label (up to 4 words, starting with a letter), then the value
const KV = /^\s*([\p{L}][\p{L}\p{N} &/'()-]{0,30}?)\s*:\s+(\S.*)$/u;
const KNOWN_LABEL = /^(name|full name|company|business|phone|mobile|whatsapp|telephone|tel|e-?mail|country|city|address|delivery|delivery address|delivery date|date|deadline|reference|order|order reference|quantity|qty|product|products|size|total|price|status|note|notes|region|trade|الاسم|الشركة|الهاتف|الجوال|البريد|الدولة|المدينة|العنوان|التوصيل|الكمية|المرجع|المنتج)$/iu;

// inside a line, the things worth picking out (the earliest match wins; at one place, the first group listed)
const TOKEN = new RegExp([
  '(https?:\\/\\/[^\\s]+)', // 1 link
  '\\*\\*([^*\\n]+)\\*\\*', // 2 bold
  '([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,})', // 3 e-mail
  '(\\b[A-Z]{1,3}-\\d{4}-\\d{3,6}\\b|\\bW-[A-Z0-9]{6}\\b)', // 4 a reference (order, enquiry)
  '(\\b\\d{4}-\\d{2}-\\d{2}\\b)', // 5 a date
  '((?:\\+|00)\\d[\\d -]{6,16}\\d)', // 6 a phone (with its country code)
  '(\\b(?:AED|USD|INR|SAR|EUR|GBP|Dhs?)\\s?\\d[\\d,]*(?:\\.\\d+)?\\b|\\b\\d[\\d,]*(?:\\.\\d+)?\\s?(?:AED|USD|INR|SAR|EUR|GBP)\\b)', // 7 a price
  '(\\b\\d{4,6}(?: (?:E|LS|R)\\b)?)', // 8 a product number (only if it is one of ours)
].join('|'), 'g');

type Kind = 'text' | 'li' | 'kv' | 'link' | 'blank';
const kindOf = (line: string): Kind => {
  if (!line.trim()) return 'blank';
  if (URL_LINE.test(line)) return 'link';
  if (BULLET.test(line)) return 'li';
  const kv = KV.exec(line);
  if (kv && !/https?$/i.test(kv[1]) && kv[1].trim().split(/\s+/).length <= 4) return 'kv';
  return 'text';
};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, parent?: HTMLElement): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  parent?.appendChild(e);
  return e;
}
const unit = (tag: 'span' | 'strong' | 'a', cls: string, text: string, parent: HTMLElement) => {
  const u = el(tag, `w${cls ? ` ${cls}` : ''}`, parent);
  u.textContent = text;
  return u;
};

function niceDate(iso: string, lang: string) {
  const d = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(lang, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

/** the words and items of one run of text, into `parent`, as `.w` units */
function inline(parent: HTMLElement, text: string, deps: RichDeps, seen?: Map<string, { href: string; name: string; pack?: string }>) {
  const plain = (s: string) => {
    s.split(/(\s+)/).forEach((part) => {
      if (!part) return;
      if (/^\s+$/.test(part)) parent.appendChild(document.createTextNode(' '));
      else unit('span', '', part, parent);
    });
  };
  let at = 0;
  TOKEN.lastIndex = 0;
  for (let m = TOKEN.exec(text); m; m = TOKEN.exec(text)) {
    plain(text.slice(at, m.index));
    at = m.index + m[0].length;
    if (m[1]) {
      // a link, and any full stop or bracket stuck to its end
      const [, url, tail] = /^(.*?)([.,;:!?)]*)$/.exec(m[1])!;
      const w = el('span', 'w rx-tok--url', parent);
      w.appendChild(deps.link(url));
      if (tail) w.appendChild(document.createTextNode(tail));
    } else if (m[2]) unit('strong', 'rx-b', m[2], parent);
    else if (m[3]) unit('span', 'rx-tok rx-tok--email', m[3], parent);
    else if (m[4]) unit('span', 'rx-tok rx-tok--ref', m[4], parent);
    else if (m[5]) { const u = unit('span', 'rx-tok rx-tok--date', niceDate(m[5], deps.lang), parent); u.title = m[5]; }
    else if (m[6]) unit('span', 'rx-tok rx-tok--phone', m[6].replace(/\s+/g, ' '), parent);
    else if (m[7]) unit('span', 'rx-tok rx-tok--money', m[7], parent);
    else if (m[8]) {
      const p = deps.product(m[8]);
      if (p) { const a = unit('a', 'rx-tok rx-tok--code', m[8], parent) as HTMLAnchorElement; a.href = p.href; a.title = p.name; seen?.set(m[8].toUpperCase(), p); }
      else plain(m[8]);
    }
  }
  plain(text.slice(at));
}

/** her reply into `li`, laid out; returns its `.w` units in reading order */
export function richInto(li: HTMLElement, text: string, deps: RichDeps): HTMLElement[] {
  li.textContent = '';
  const box = el('div', 'rx', li);
  const seen = new Map<string, { href: string; name: string; pack?: string }>(); // (our products she names, for the list under the reply)
  const lines = String(text ?? '').replace(/\r\n?/g, '\n').split('\n');
  const kinds = lines.map(kindOf);
  // a "Label: value" line stands alone as a detail only with a label we know; two or more always do
  for (let i = 0; i < lines.length; i++) {
    if (kinds[i] !== 'kv') continue;
    const run = [i];
    while (kinds[run[run.length - 1] + 1] === 'kv') run.push(run[run.length - 1] + 1);
    if (run.length === 1 && !KNOWN_LABEL.test(KV.exec(lines[i])![1].trim())) kinds[i] = 'text';
    i = run[run.length - 1];
  }
  let i = 0;
  const blocks: HTMLElement[] = [];
  while (i < lines.length) {
    const k = kinds[i];
    if (k === 'blank') { i++; continue; }
    if (k === 'kv') {
      const dl = el('dl', 'rx-kv', box);
      for (; kinds[i] === 'kv'; i++) {
        const [, label, value] = KV.exec(lines[i])!;
        const row = el('div', 'rx-kv__row', dl);
        unit('span', '', label.trim(), el('dt', '', row));
        inline(el('dd', '', row), value.trim(), deps, seen);
      }
      blocks.push(dl);
      continue;
    }
    if (k === 'li') {
      const ordered = !!BULLET.exec(lines[i])![1];
      const list = el(ordered ? 'ol' : 'ul', 'rx-list', box);
      for (; kinds[i] === 'li'; i++) inline(el('li', '', list), BULLET.exec(lines[i])![2], deps, seen);
      blocks.push(list);
      continue;
    }
    if (k === 'link') {
      const p = el('p', 'rx-links', box);
      for (; kinds[i] === 'link'; i++) { inline(p, lines[i].trim(), deps, seen); p.appendChild(document.createTextNode(' ')); }
      blocks.push(p);
      continue;
    }
    // text: lines kept together until a blank line or another kind of line
    const p = el('p', 'rx-p', box);
    let first = true;
    for (; kinds[i] === 'text'; i++) {
      if (!first) el('br', '', p);
      inline(p, lines[i].trim(), deps, seen);
      first = false;
    }
    blocks.push(p);
  }
  // a line ending in ":" just before a list or details card leads into it
  blocks.forEach((b, n) => {
    const next = blocks[n + 1];
    if (b.classList.contains('rx-p') && next && /^(UL|OL|DL)$/.test(next.tagName) && /:\s*$/.test(b.textContent || '')) b.classList.add('rx-lead');
  });
  // her question for the visitor, when the reply ends with one (and says something before it): set apart
  const last = blocks[blocks.length - 1];
  const ask = blocks.length > 1 && last?.classList.contains('rx-p') && /[?؟]\s*$/.test(last.textContent || '');
  if (ask) last.classList.add('rx-ask');
  // the products she named, each with its name and a way to its page (before her question, which stays last)
  if (seen.size) {
    const wrap = el('div', 'rx-prods');
    unit('span', 'rx-prods__head', deps.t(seen.size === 1 ? 'Product in this answer' : 'Products in this answer'), wrap);
    seen.forEach((p, ref) => {
      const a = el('a', 'w rx-prod', wrap) as HTMLAnchorElement;
      a.href = p.href;
      el('span', 'rx-prod__code', a).textContent = ref;
      const say = el('span', 'rx-prod__text', a);
      el('span', 'rx-prod__name', say).textContent = p.name;
      if (p.pack) el('span', 'rx-prod__pack', say).textContent = p.pack;
      a.insertAdjacentHTML('beforeend', '<svg class="rx-prod__go" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6"/></svg>');
    });
    if (ask) box.insertBefore(wrap, last); else box.appendChild(wrap);
  }
  return [...box.querySelectorAll<HTMLElement>('.w')];
}

/** the visitor's line into `li`: as written, phone and e-mail picked out, and the contact details found in it */
export function youInto(li: HTMLElement, text: string, deps: RichDeps) {
  li.textContent = '';
  const p = el('span', 'rx-you', li);
  let at = 0;
  const PICK = /([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})|((?:\+|00)\d[\d -]{6,16}\d)/g;
  for (let m = PICK.exec(text); m; m = PICK.exec(text)) {
    p.appendChild(document.createTextNode(text.slice(at, m.index)));
    const s = el('span', `rx-tok ${m[1] ? 'rx-tok--email' : 'rx-tok--phone'}`, p);
    s.textContent = m[0];
    at = m.index + m[0].length;
  }
  p.appendChild(document.createTextNode(text.slice(at)));
  const found = extractContact(text);
  // (the phone and e-mail as the visitor wrote them: "+91 70109 98785" reads better than "+917010998785")
  const typedPhone = text.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, ' ').match(/(?:\+|00)\d[\d -]{6,16}\d/)?.[0];
  const rows = ([['Name', found.name], ['Company', found.company], ['Phone', found.phone && (typedPhone || found.phone)], ['Email', found.email]] as const).filter(([, v]) => v);
  if (!rows.some(([k]) => k === 'Phone' || k === 'Email')) return; // (a name alone in a sentence isn't worth a card)
  const card = el('span', 'rx-mine', li);
  el('span', 'rx-mine__head', card).textContent = deps.t('Shared with Arifa');
  rows.forEach(([k, v]) => {
    const row = el('span', 'rx-mine__row', card);
    el('span', 'rx-mine__k', row).textContent = deps.t(k);
    el('span', 'rx-mine__v', row).textContent = v as string;
  });
}
