/*
  The CMS's one rich-text format (#354, 19 Dec): a small Markdown the backend checks on save.

    **bold**   *italic*   [label](/contact)   ## heading   ### small heading   - item   1. item

  Plain text is valid rich text, so everything written before shows as it did. The CMS never stores HTML, so
  nothing here is injected as HTML: each mark becomes a React element. Links go only to a site path (made local
  with lh(), so /ar stays /ar), https:// or http:// (a new tab), mailto: or tel:; any other target shows as text.

  <RichLines> is for text inside a <p> (section bodies, a product's description, a family's blurb): it keeps to
  inline elements, so a heading becomes bold and a list item a line with its bullet. plainText() drops the
  marks, for short labels and meta tags.
*/
import { Fragment, type ReactNode } from 'react';
import { lh } from '@/i18n';

const TOKEN = /\*\*(?=\S)(.+?)(?<=\S)\*\*|(?<![\w*])\*(?=\S)(.+?)(?<=\S)\*(?![\w*])|\[([^\]\n]*)\]\(([^)\s]*)\)/g;
const SAFE = /^(https?:\/\/\S+|\/\S*|mailto:\S+|tel:[+\d][\d\s-]*)$/;
const HEADING = /^#{2,3}\s+/;
const BULLET = /^\s*[-*]\s+/;

/** bold, italic and links inside one line */
function inline(line: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of line.matchAll(TOKEN)) {
    const at = m.index ?? 0;
    if (at > last) out.push(line.slice(last, at));
    if (m[1] !== undefined) out.push(<strong key={at}>{m[1]}</strong>);
    else if (m[2] !== undefined) out.push(<em key={at}>{m[2]}</em>);
    else {
      const [label, target] = [m[3] || m[4], m[4]];
      if (!SAFE.test(target)) out.push(label);
      else if (target.startsWith('/')) out.push(<a key={at} className="link" href={lh(target)}>{label}</a>);
      else if (/^https?:/.test(target)) out.push(<a key={at} className="link" href={target} target="_blank" rel="noopener">{label}</a>);
      else out.push(<a key={at} className="link" href={target}>{label}</a>);
    }
    last = at + m[0].length;
  }
  if (last < line.length) out.push(line.slice(last));
  return out;
}

/** the text inside a <p>: one line per line, headings in bold, list items with their bullet */
export function RichLines({ text }: { text: string }) {
  const lines = text.replace(/\r\n/g, '\n').split(/\n+/).map((l) => l.trim()).filter(Boolean);
  return (
    <>
      {lines.map((l, i) => (
        <Fragment key={i}>
          {i > 0 && <br />}
          {HEADING.test(l) ? <strong>{inline(l.replace(HEADING, ''))}</strong> : BULLET.test(l) ? <>• {inline(l.replace(BULLET, ''))}</> : inline(l)}
        </Fragment>
      ))}
    </>
  );
}

/** the same words without the marks (a link keeps its label) */
export function plainText(text: string): string {
  return text
    .replace(/\[([^\]\n]*)\]\(([^)\s]*)\)/g, (_, label: string, target: string) => label || target)
    .replace(/\*\*(?=\S)(.+?)(?<=\S)\*\*/g, '$1')
    .replace(/(?<![\w*])\*(?=\S)(.+?)(?<=\S)\*(?![\w*])/g, '$1')
    .replace(/^#{2,3}\s+/gm, '')
    .replace(/^\s*(?:[-*]|\d+\.)\s+/gm, '');
}
