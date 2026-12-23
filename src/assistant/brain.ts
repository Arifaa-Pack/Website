/*
  Arifa's answers: every turn goes to the Arifa backend (POST /v1/public/sessions/{id}/messages,
  src/lib/arifaApi.ts). There is no built-in or scripted assistant.

  A turn sends the visitor's words, the page's language and where the visitor is (siteContext()),
  and streams back the backend's site actions (to `onAction`, as soon as each is known) and its
  reply. When the backend can't answer (not set up, not reachable, or busy), the reply says so
  plainly and, as WEBSITE_API.md §4 asks, offers WhatsApp click-to-chat.
*/
import { isArPage, tc } from '@/i18n/client';
import { apiEnabled, sendMessage, siteContext, ApiError, type SiteAction } from '@/lib/arifaApi';
import { phone } from '@/data/site';

// WhatsApp click-to-chat: the last resort when the assistant can't answer
const WHATSAPP = (process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || phone.packaging.tel).replace(/\D/g, '');
export const whatsappLink = () => `https://wa.me/${WHATSAPP}`;

/** a turn's options: how the visitor spoke, and where the backend's site actions go */
export type TurnOpts = { input?: 'text' | 'voice'; onAction?: (a: SiteAction) => void; onStatus?: (text: string) => void };
/** a turn's result: the line to show, and the WhatsApp link when the backend couldn't answer */
export type Turn = { say: string; whatsapp?: string };

export function createBrain() {
  let voiceConsent = false; // the visitor turned the mic on (sent when a backend session starts)
  let online = apiEnabled(); // did the backend answer the last turn?

  const unavailable = (): Turn => ({
    say: tc('I’m not available right now. Please message our team on WhatsApp and they’ll help you straight away.'),
    whatsapp: whatsappLink(),
  });

  return {
    async reply(text: string, opts: TurnOpts = {}): Promise<Turn> {
      if (!apiEnabled()) { online = false; return unavailable(); }
      // 4 Dec (backend Bug_Fix_1): the quotation goes to ONE channel the backend picks (WhatsApp, Telegram or
      // email) and the assistant's reply already says which: no fixed "on WhatsApp" line
      const handedOver = tc('A member of our sales team will continue with you shortly.');
      try {
        // the reply's language is the backend's to choose from what the visitor writes (six languages:
        // WEBSITE_API.md §2); the page's own language goes in context.locale, and starts the session
        const r = await sendMessage(text, {
          language: undefined,
          sessionLanguage: isArPage() ? 'ar' : 'en',
          voiceConsent,
          context: siteContext({ input: opts.input || 'text' }),
          onAction: opts.onAction,
          onStatus: opts.onStatus, // (what the backend is doing, for the thinking bubble: #313)
        });
        online = true;
        console.info('[Arifa] answered by the backend');
        // handed over: a person takes it from here (or the site's AI budget is used up): WhatsApp is offered too (§4)
        if (r.handed_over) return { say: r.reply || handedOver, whatsapp: whatsappLink() };
        return { say: r.reply || tc('One moment, a member of our team is with you.') };
      } catch (e) {
        const status = e instanceof ApiError ? e.status : 0;
        console.warn('[Arifa] backend did not answer:', e instanceof ApiError ? `${e.status} ${e.reason || ''}` : e);
        // #224 / #312 (16 Dec): the backend says what is wrong in words for the visitor (the day's limit, the
        // assistant paused, a phone without its country code ...): show them. A 503 (paused, limit) keeps WhatsApp.
        const detail = e instanceof ApiError ? e.detail : null;
        if (status !== 0 && detail) {
          online = true;
          return status === 503 ? { say: detail, whatsapp: whatsappLink() } : { say: detail };
        }
        // the human check (Turnstile) didn't pass before the session could start: the backend wasn't asked
        // at all, so not "unavailable": ask for a reload (WEBSITE_API.md §5: 403 → reload the widget)
        if (e instanceof ApiError && /^turnstile/.test(e.reason || '')) {
          online = apiEnabled();
          return { say: tc('I couldn’t start our chat: the security check didn’t finish. Please reload the page and try again.') };
        }
        // the backend answered, and said no without words for the visitor
        if (status === 429) { online = true; return { say: tc('Please slow down a moment, then try again.') }; }
        if (status === 422) { online = true; return { say: tc('Sorry, I couldn’t take that message. Could you say it another way?') }; }
        // 503, or not reachable at all: the generic line only for a network failure (#224)
        online = status === 503;
        return unavailable();
      }
    },
    /** did the backend answer the last turn? (the panel's "Live AI" / "Offline" tag) */
    online: () => online,
    /** the visitor tapped the mic: a new backend session starts with voice consent */
    setVoiceConsent(v: boolean) { voiceConsent = v; },
  };
}
