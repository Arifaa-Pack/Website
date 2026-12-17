/*
  Visitor events for the Arifa backend (POST /v1/public/sessions/{id}/events, WEBSITE_API.md §3.6).

  The site tells the assistant where the visitor is as they browse:
    page_view       each page
    product_open    a product page, or a product's quick view on /products
    product_dwell   20 seconds on that product
    enquiry_add     a product added to the enquiry list
    idle            45 seconds without a move on Contact

  Nothing is sent before the visitor has talked to Arifa (no conversation, no events: arifaApi.ts
  sendEvent), and the backend decides whether to say anything: at most 3 times a visit. When it
  does, the reply (and any actions) go to `show`, which puts them in the panel.

  Quiet rule (FRONTEND_GUIDE step 5, 1 Dec #86): no event at all while the assistant is answering
  (from sending a message until its reply is done) and none during a voice call. `quiet()` says so;
  an event that falls in that time is dropped, not sent later.

  The greeting (#233, #308, 16 Dec): a visitor who has not written after about 40 seconds on the site gets one
  short greeting written by the AI for the page (the timer pauses while the assistant answers or the visitor
  types); once a visit (this tab). It is the one event sent without a conversation: it starts one.
*/
import { apiEnabled, sendEvent, sendGreeting, siteContext, type EventOut, type EventType } from '@/lib/arifaApi';
import { enquiry } from '@/lib/enquiry';

const DWELL = 20_000;
const IDLE = 45_000;
const GREETING = 40_000;
const GREETED = 'kx_greeted';

export function initNudges({ show, quiet = () => false, hasWritten = () => false, typing = () => false }: {
  show: (out: EventOut) => void; quiet?: () => boolean; hasWritten?: () => boolean; typing?: () => boolean;
}) {
  if (!apiEnabled()) return;

  // #233: one greeting for a new visitor who has not written after 40 s (the backend decides whether to answer)
  let greeted = false;
  try { greeted = sessionStorage.getItem(GREETED) === '1'; } catch { /* private mode */ }
  if (!greeted) {
    let waited = 0;
    const tick = setInterval(() => {
      if (hasWritten()) { clearInterval(tick); return; }
      if (quiet() || typing()) return; // (paused while she answers or the visitor types)
      waited += 1000;
      if (waited < GREETING) return;
      clearInterval(tick);
      try { sessionStorage.setItem(GREETED, '1'); } catch { /* private mode */ }
      void sendGreeting(siteContext()).then((out) => { if (out?.reply || out?.actions?.length) show(out); });
    }, 1000);
  }

  const send = async (type: EventType, opts: Parameters<typeof sendEvent>[1] = {}) => {
    if (quiet()) return; // (the assistant is answering, or a voice call is on)
    const out = await sendEvent(type, opts);
    if (out?.reply || out?.actions?.length) show(out);
  };

  send('page_view');

  // a product in view: say so, and again after 20 s on it
  let dwell: ReturnType<typeof setTimeout> | null = null;
  const onProduct = (quickViewId: string | null) => {
    const context = siteContext(quickViewId ? { quick_view_id: quickViewId } : {});
    send('product_open', { context });
    if (dwell) clearTimeout(dwell);
    dwell = setTimeout(() => send('product_dwell', { seconds: DWELL / 1000, context }), DWELL);
  };
  if (siteContext().page === 'product') onProduct(null);
  document.addEventListener('arifa:product-open', (e) => onProduct((e as CustomEvent).detail?.id || null));
  document.addEventListener('arifa:product-close', () => { if (dwell) clearTimeout(dwell); dwell = null; });

  // something added to the enquiry list (not removed)
  let known = new Set(enquiry.list().map((i) => i.id));
  enquiry.subscribe((items) => {
    const added = items.some((i) => !known.has(i.id));
    known = new Set(items.map((i) => i.id));
    if (added) send('enquiry_add');
  });

  // Contact: 45 s without a move (once per still spell)
  if (siteContext().page === 'contact') {
    let idle: ReturnType<typeof setTimeout> | null = null;
    const wake = () => {
      if (idle) clearTimeout(idle);
      idle = setTimeout(() => send('idle', { seconds: IDLE / 1000 }), IDLE);
    };
    ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'].forEach((t) => window.addEventListener(t, wake, { passive: true }));
    wake();
  }
}
