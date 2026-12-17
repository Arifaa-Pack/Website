/*
  #254 (16 Dec): the site never shows its built-in text silently. Without a CMS address (ARIFA_CONTENT_URL, or
  NEXT_PUBLIC_ARIFA_API_URL when the content API is on the same backend) every section falls back to the site's
  own files: the server log says so once (src/lib/arifaContent.ts, also while building), and in development a strip
  on every page says so too. /api/content-check shows what the CMS sends for a page.
*/
import { contentEnabled } from '@/lib/arifaContent';

export function CmsWarning() {
  if (contentEnabled() || process.env.NODE_ENV === 'production') return null;
  return (
    <div
      role="alert"
      data-cms-warning=""
      style={{
        position: 'fixed', insetInline: 0, top: 0, zIndex: 2147483647, pointerEvents: 'none', padding: '6px 14px',
        background: '#b3261e', color: '#fff', font: '600 13px/1.4 system-ui, sans-serif', textAlign: 'center',
      }}
    >
      CMS not connected: this page shows the site&apos;s built-in text. Set ARIFA_CONTENT_URL or
      NEXT_PUBLIC_ARIFA_API_URL in .env.local and restart (check: /api/content-check).
    </div>
  );
}
