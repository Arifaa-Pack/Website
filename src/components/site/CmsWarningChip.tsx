'use client';
/*
  The "CMS not connected" note (development only, CmsWarning.tsx): a small chip beside Next.js's own dev
  button (the "N", bottom left). After 5 seconds it folds to a red dot, so it covers nothing; pointing at it
  (or focusing it) opens it again, its title says what to do, and ✕ hides it for this visit (this tab).
  The browser console says it once too.
*/
import { useEffect, useState, useSyncExternalStore } from 'react';

const KEY = 'kx_cms_warning_hidden';
const HOW = 'This page shows the site’s built-in text. Set ARIFA_CONTENT_URL or NEXT_PUBLIC_ARIFA_API_URL in .env.local and restart the dev server. Check: /api/content-check';

// closed in this tab? (read from sessionStorage; the server, and the first paint, count it as closed)
const listeners = new Set<() => void>();
const readClosed = () => { try { return sessionStorage.getItem(KEY) === '1'; } catch { return false; } };
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

export function CmsWarningChip() {
  const hidden = useSyncExternalStore(subscribe, readClosed, () => true);
  const [small, setSmall] = useState(false);
  useEffect(() => {
    console.warn(`[Arifa] CMS not connected. ${HOW}`);
    const t = setTimeout(() => setSmall(true), 5000);
    return () => clearTimeout(t);
  }, []);
  if (hidden) return null;
  const close = () => {
    try { sessionStorage.setItem(KEY, '1'); } catch { /* private mode */ }
    listeners.forEach((fn) => fn());
  };
  return (
    <div
      role="status"
      data-cms-warning=""
      title={HOW}
      tabIndex={0}
      onMouseEnter={() => setSmall(false)}
      onMouseLeave={() => setSmall(true)}
      onFocus={() => setSmall(false)}
      onBlur={() => setSmall(true)}
      style={{
        position: 'fixed', left: 64, bottom: 24, zIndex: 2147483000, display: 'flex', alignItems: 'center', gap: small ? 0 : 8,
        maxWidth: 'calc(100vw - 80px)', padding: small ? 7 : '6px 6px 6px 12px', borderRadius: 999,
        background: 'rgba(255,255,255,0.92)', color: '#3b1a14', boxShadow: '0 0 0 1px rgba(179,38,30,0.35), 0 8px 24px -10px rgba(0,0,0,0.45)',
        WebkitBackdropFilter: 'blur(12px)', backdropFilter: 'blur(12px)',
        font: '500 12px/1.3 system-ui, sans-serif', letterSpacing: 0, cursor: 'help',
      }}
    >
      <span aria-hidden="true" style={{ width: 8, height: 8, flex: 'none', borderRadius: '50%', background: '#d93025', boxShadow: '0 0 0 3px rgba(217,48,37,0.18)' }} />
      {!small && <span>CMS not connected · dev</span>}
      {!small && <button
        type="button"
        onClick={close}
        aria-label="Hide this note for this visit"
        style={{
          display: 'grid', placeItems: 'center', width: 22, height: 22, flex: 'none', border: 0, borderRadius: '50%',
          background: 'rgba(59,26,20,0.08)', color: 'inherit', font: '600 12px/1 system-ui, sans-serif', cursor: 'pointer',
        }}
      >
        ✕
      </button>}
    </div>
  );
}
