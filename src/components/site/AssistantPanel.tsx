/*
  The Arifa assistant: the conversation card, the leaf it docks to (bottom right), the bar it docks to
  on a phone (the foot of the screen, the chat sliding up from it), and its own pointer. Everything it does is in src/assistant/assistant.ts; every answer comes from the Arifa
  backend (src/lib/arifaApi.ts, WEBSITE_API.md). There is no built-in assistant.
*/
import { t } from '@/i18n';
import { cmsSite } from '@/lib/content';
export function AssistantPanel() {
  // her fixed texts from the CMS (site.assistant), when it is connected; else the ones in assistant.ts
  const texts = (cmsSite()?.assistant || {}) as { greeting?: string | null };
  return (
    <>
      <section className="assist" data-assist="" data-lenis-prevent="" aria-label={t("Arifa assistant")} hidden {...(texts.greeting?.trim() ? { 'data-greeting': texts.greeting.trim() } : {})}>
        {/* (the halo round the panel, and the panel itself: drawn under its content) */}
        <span className="assist__glow" aria-hidden="true"></span>
        <span className="assist__bg" aria-hidden="true"></span>
        <header className="assist__head">
          <span className="assist__badge" data-assist-badge="" aria-hidden="true"></span>
          <div className="assist__id">
            <p className="assist__name">
              {t("Arifa")}{' '}<span className="mono">{t("Preview")}</span>
            </p>
            <p className="assist__sub mono" aria-hidden="true">
              <span className="assist__eq">
                <i></i>
                <i></i>
                <i></i>
                <i></i>
              </span>
              <span className="assist__state"></span>
            </p>
          </div>
          {/* phone only: fold the half-screen chat back into the bar at the foot of the screen */}
          <button className="assist__min" type="button" data-assist-min="" aria-label={t("Minimise the chat")}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 9l6 6 6-6" />
            </svg>
          </button>
          {/* side panel: the chat as a full-height panel on the right of the page, like a browser's side panel (and back) */}
          <button className="assist__side" type="button" data-assist-side="" aria-pressed="false" aria-label={t("Open the chat as a side panel")} title={t("Side panel")}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
              <path d="M14.5 4.5v15" />
            </svg>
          </button>
          {/* expand: the card opens into its own, larger chat window with the whole conversation (and back) */}
          <button className="assist__expand" type="button" data-assist-expand="" aria-pressed="false" aria-label={t("Expand the chat")} title={t("Expand")}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path className="assist__expand-open" d="M14 4h6v6M20 4l-6 6M10 20H4v-6M4 20l6-6" />
              <path className="assist__expand-shut" d="M20 4l-6 6M14 5v5h5M4 20l6-6M10 19v-5H5" />
            </svg>
          </button>
          <button className="assist__close" type="button" data-assist-close="" aria-label={t("Close the assistant")}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </header>
        <ol className="assist__log" data-assist-log="" aria-live="polite"></ol>
        <p className="assist__status mono" data-assist-status=""></p>
        <div className="assist__chips" data-assist-chips=""></div>
        {/* typing, for visitors without a microphone (or who'd rather type): the same turn as speaking */}
        <form className="assist__type" data-assist-type="" autoComplete="off">
          <label className="sr-only" htmlFor="assist-text">{t("Message Arifa")}</label>
          <input id="assist-text" name="text" type="text" maxLength={2000} placeholder={t("Type a message…")} enterKeyHint="send" />
          {/* the mic, inside the message box: talk instead of typing. Once on, it stays open (and reopens on the next page) until tapped off */}
          <button className="assist__mic" type="button" data-assist-mic="" aria-pressed="false" aria-label={t("Talk to Arifa")}>
            <span className="assist__mic-ring" aria-hidden="true"></span>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <rect x="9" y="3" width={6} height={11} rx="3" />
              <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
            </svg>
          </button>
          <button className="assist__send" type="submit" aria-label={t("Send")}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M5 12h13M13 6l6 6-6 6" />
            </svg>
          </button>
        </form>
        <p className="assist__voice mono" data-assist-voice="" aria-live="polite"></p>
      </section>
      {/* the leaf: fixed in the bottom-right corner, tap it to open the chat; the chat's mic starts the voice orb (src/assistant/dock.ts) */}
      <button className="assist-dock" type="button" data-assist-dock="" aria-label={t("Arifa assistant: tap to chat")} title={t("Tap to chat")} hidden>
        {/* the voice orb: our greens swirling behind the leaf while she listens and speaks */}
        <span className="assist-orb" aria-hidden="true">
          <i></i>
          <i></i>
          <i></i>
          <i></i>
        </span>
        <span className="assist-dock__float">
          <span className="assist-dock__leaf" data-assist-leaf=""></span>
        </span>
      </button>
      {/* phone: the closed dock, a bar at the foot of the screen: type in it (only the keyboard opens), talk
          with its mic, or open the chat with its arrow (it slides up to half the screen, the page stays live
          above it). When she has done something on the page, the bar says what she did, in one line */}
      <div className="assist-bar" data-assist-bar="" data-lenis-prevent="" hidden>
        {/* the bar is the text box: tap it and only the keyboard opens (the chat stays closed). Her answer
            shows over the page, above the bar; the arrow opens the whole conversation */}
        <form className="assist-bar__form" data-assist-bar-form="" autoComplete="off">
          <span className="assist-bar__leaf" aria-hidden="true">
            <span className="assist-orb">
              <i></i>
              <i></i>
              <i></i>
              <i></i>
            </span>
            <span className="assist-bar__svg" data-assist-bar-leaf=""></span>
          </span>
          <span className="assist-bar__field">
            <label className="sr-only" htmlFor="assist-bar-text">{t("Message Arifa")}</label>
            <input id="assist-bar-text" className="assist-bar__input" name="text" type="text" maxLength={2000} placeholder={t("Ask Arifa about any product…")} enterKeyHint="send" />
            <span className="assist-bar__done" data-assist-bar-done="" aria-hidden="true"></span>
            <span className="assist-bar__live" data-assist-bar-live=""></span>
          </span>
          <button className="assist-bar__btn assist-bar__send" type="submit" aria-label={t("Send")}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M5 12h13M13 6l6 6-6 6" />
            </svg>
          </button>
        </form>
        <button className="assist-bar__btn assist-bar__mic" type="button" data-assist-bar-mic="" aria-label={t("Talk to Arifa")}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <rect x="9" y="3" width={6} height={11} rx="3" />
            <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
          </svg>
        </button>
        <button className="assist-bar__btn" type="button" data-assist-bar-up="" aria-label={t("Open the chat")}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 15l6-6 6 6" />
          </svg>
        </button>
      </div>
      {/* what she hears and says while the orb is on, beside the leaf */}
      {/* her words, over the page: beside what she is showing (a product, a section), else beside the leaf.
          The whole conversation is in the text box: "Open the chat" (or tap the leaf) */}
      <div className="assist-cap" data-assist-cap="" aria-live="polite" hidden>
        <p className="assist-cap__state mono" data-assist-cap-state=""></p>
        <p className="assist-cap__line" data-assist-cap-line=""></p>
        <button type="button" className="assist-cap__open mono" data-assist-cap-open="">{t("Open the chat")}</button>
      </div>
      {/* the assistant's own pointer */}
      <div className="assist-cursor" data-assist-cursor="" aria-hidden="true">
        <svg viewBox="0 0 24 24">
          <path d="M5 3l14 9-6.6 1.5L9.5 20z" />
        </svg>
        <span className="assist-cursor__tag mono">{t("Arifa")}</span>
      </div>
    </>
  );
}
