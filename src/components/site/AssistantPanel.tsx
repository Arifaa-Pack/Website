/*
  The Arifa assistant: the conversation card, the leaf it docks to (bottom right), the bar it docks to
  on a phone (the foot of the screen, the chat sliding up from it), and its own pointer. Everything it does is in src/assistant/assistant.ts; every answer comes from the Arifa
  backend (src/lib/arifaApi.ts, WEBSITE_API.md). There is no built-in assistant.
*/
import { t } from '@/i18n';
import { cmsSite } from '@/lib/content';
import { ArifaWord } from './LogoMark';
// (plain ES5, runs while the page is still being read: no React, no modules)
const EARLY_RESTORE = `try{(function(){
if(!window.matchMedia('(min-width: 721px)').matches)return;
var s=JSON.parse(sessionStorage.getItem('arifa-assist')||'null'),k=JSON.parse(sessionStorage.getItem('arifa-assist-view')||'null');
if(!s||!s.open||!k||k.n!==(s.log||[]).length)return;
var nv=performance.getEntriesByType&&performance.getEntriesByType('navigation')[0];
if(nv&&nv.type==='reload'&&(s.log||[]).some(function(m){return m.who==='you';}))return;
var c=document.querySelector('[data-assist]'),l=c&&c.querySelector('[data-assist-log]'),d=document.querySelector('[data-assist-dock]');
if(!c||!l)return;
var v=s.view||(s.expanded?'window':'card');
c.hidden=false;c.classList.add('is-docked');
if(v==='window')c.classList.add('is-expanded');
if(v==='side'){c.classList.add('is-side');document.documentElement.classList.add('assist-side');}
if(d)d.hidden=false;
l.innerHTML=k.html;l.scrollTop=l.scrollHeight;
var n=document.querySelector('[data-nav-logo] .logo-svg');
if(n){var mk=function(id){var g=n.cloneNode(true),w=g.querySelector('.logo-word'),lg=g.querySelector('linearGradient');if(w)w.parentNode.removeChild(w);if(lg)lg.id=id;g.querySelector('.logo-leaves').setAttribute('fill','url(#'+id+')');g.setAttribute('viewBox','20.5 20.7 347.6 408.6');g.removeAttribute('class');return g;};
var lb=d&&d.querySelector('[data-assist-leaf]'),bd=c.querySelector('[data-assist-badge]');
if(lb&&!lb.firstChild)lb.appendChild(mk('arifa-leaf-dock'));if(bd&&!bd.firstChild)bd.appendChild(mk('arifa-leaf-badge'));}
c.setAttribute('data-early','1');
})()}catch(e){}`;
export function AssistantPanel() {
  // her fixed texts from the CMS (site.assistant), when it is connected; else the ones in assistant.ts
  const texts = (cmsSite()?.assistant || {}) as { greeting?: string | null };
  return (
    <>
      <section className="assist" data-assist="" data-lenis-prevent="" aria-label={t("Arifa assistant")} hidden suppressHydrationWarning {...(texts.greeting?.trim() ? { 'data-greeting': texts.greeting.trim() } : {})}>
        {/* (the halo round the panel, and the panel itself: drawn under its content) */}
        <span className="assist__glow" aria-hidden="true"></span>
        <span className="assist__bg" aria-hidden="true"></span>
        <header className="assist__head">
          <span className="assist__badge" data-assist-badge="" aria-hidden="true" suppressHydrationWarning dangerouslySetInnerHTML={{ __html: '' }}></span>
          <div className="assist__id">
            <p className="assist__name">
              <ArifaWord />
              <span className="assist__name-text">{t("Arifa")}</span>{' '}<span className="mono">{t("Preview")}</span>
            </p>
            <p className="assist__sub mono" aria-hidden="true">
              {/* her state, as a pill: Online / Offline, and Thinking, Listening, Speaking while she works (assistant.css) */}
              <span className="assist__state"></span>
            </p>
          </div>
          {/* phone only: fold the half-screen chat back into the bar at the foot of the screen */}
          <button className="assist__min" type="button" data-assist-min="" aria-label={t("Minimise the chat")}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 9l6 6 6-6" />
            </svg>
          </button>
          {/* the history: her past conversations in this browser (90 days), to open one again and carry on */}
          <button className="assist__hist" type="button" data-assist-hist="" aria-pressed="false" aria-label={t("Your past conversations")} title={t("History")}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1" />
              <path d="M3.5 4.5v4h4" />
              <path d="M12 7.5V12l3 2" />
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
        {/* (its lines are put back by the early restore below, before React takes over: React leaves them be) */}
        {/* the history list, in place of the conversation while it is open (assistant.ts showHistory) */}
        <div className="assist__history" data-assist-history="" hidden></div>
        <ol className="assist__log" data-assist-log="" aria-live="polite" suppressHydrationWarning dangerouslySetInnerHTML={{ __html: '' }}></ol>
        <p className="assist__status mono" data-assist-status=""></p>
        <div className="assist__chips" data-assist-chips=""></div>
        {/* typing, for visitors without a microphone (or who'd rather type): the same turn as speaking */}
        <form className="assist__type" data-assist-type="" autoComplete="off">
          <label className="sr-only" htmlFor="assist-text">{t("Message Arifa")}</label>
          {/* (a text area: a long message stays in view, the box grows to five lines; Enter sends, Shift+Enter: a new line) */}
          <textarea id="assist-text" name="text" rows={1} maxLength={2000} placeholder={t("Type a message…")} enterKeyHint="send"></textarea>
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
      <button className="assist-dock" type="button" data-assist-dock="" aria-label={t("Arifa assistant: tap to chat")} title={t("Tap to chat")} hidden suppressHydrationWarning>
        {/* the voice orb: our greens swirling behind the leaf while she listens and speaks */}
        <span className="assist-orb" aria-hidden="true">
          <i></i>
          <i></i>
          <i></i>
          <i></i>
        </span>
        <span className="assist-dock__float">
          <span className="assist-dock__leaf" data-assist-leaf="" suppressHydrationWarning dangerouslySetInnerHTML={{ __html: '' }}></span>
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
      {/* the chat open on the last page comes back open here, as it was, before the page is first drawn (so a
          page change never seems to reload her): src/assistant/assistant.ts saves it as the page is left */}
      <script dangerouslySetInnerHTML={{ __html: EARLY_RESTORE }} />
      <i id="arifa-assist-ready" hidden></i>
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
