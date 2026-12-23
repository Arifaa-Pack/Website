/*
  #254 (16 Dec): the site never shows its built-in text silently. Without a CMS address (ARIFA_CONTENT_URL, or
  NEXT_PUBLIC_ARIFA_API_URL when the content API is on the same backend) every section falls back to the site's
  own files: the server log says so once (src/lib/arifaContent.ts, also while building), and in development a
  small chip in the bottom-left corner says so too (CmsWarningChip: it covers nothing of the page, says the rest
  on hover, and ✕ hides it for the visit). /api/content-check shows what the CMS sends for a page.
*/
import { contentEnabled } from '@/lib/arifaContent';
import { CmsWarningChip } from './CmsWarningChip';

export function CmsWarning() {
  if (contentEnabled() || process.env.NODE_ENV === 'production') return null;
  return <CmsWarningChip />;
}
