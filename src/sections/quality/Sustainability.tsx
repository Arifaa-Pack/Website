/*
  04 · sustainability: what the range is made of, counted family by family.

  One bar is the whole range, a segment per family sized by its products: the aluminium families in green,
  the rest in grey. Beside it, the share that is aluminium; under it, the families as links to the catalogue
  (hovering a family lights its segment: qualityLine.ts, initMaterials). The counts are the catalogue's own.
*/
import type { CSSProperties } from 'react';
import { ALU_FAMILIES, getFamilyInfo, getStats } from '@/data/catalogue';
import { t, lh } from '@/i18n';
import { CmsText } from '@/components/site/CmsText';

// greens for the aluminium families, greys for the rest (largest family first, darkest first)
const ALU_TONES = ['#2f6b1a', '#43912a', '#5ba829', '#8cc763', '#bfe0a3'];
const OTHER_TONES = ['#5d5952', '#99948c', '#cfcbc3'];
const LIGHT = new Set(['#8cc763', '#bfe0a3', '#cfcbc3']); // (dark numbers on these)

export function Sustainability() {
  const stats = getStats();
  const fams = getFamilyInfo().filter((f) => f.count > 0).sort((a, b) => b.count - a.count);
  const alu = fams.filter((f) => ALU_FAMILIES.has(f.id)).map((f, i) => ({ ...f, alu: true, tone: ALU_TONES[i % ALU_TONES.length] }));
  const other = fams.filter((f) => !ALU_FAMILIES.has(f.id)).map((f, i) => ({ ...f, alu: false, tone: OTHER_TONES[i % OTHER_TONES.length] }));
  const all = [...alu, ...other];
  const pct = stats.products ? Math.round((stats.alu / stats.products) * 100) : 0;
  const groups = [
    { key: 'alu', title: t('Aluminium'), count: stats.alu, tag: t('Recyclable again and again'), list: alu },
    { key: 'other', title: t('Other materials'), count: stats.other, tag: null, list: other },
  ];

  return (
    <section className="q-sus" id="sustainability" data-theme="light">
      <div className="wrap">
        <div className="q-sus__head">
          <div>
            <p className="eyebrow">
              <CmsText section="sustainability" field="eyebrow">{t('Sustainability')}</CmsText>
            </p>
            <h2 className="q-h2">
              <CmsText section="sustainability" field="heading">
                {t('Mostly aluminium.')}
                <br />
                <span className="is-dim">{t('Counted, not estimated.')}</span>
              </CmsText>
            </h2>
          </div>
          <p className="q-sus__lede">
            <CmsText section="sustainability" field="body">
              {t('Aluminium can be recycled again and again without losing its quality. Here is our range, counted family by family.')}
            </CmsText>
          </p>
        </div>

        <div className="q-comp" data-mat="">
          <div className="q-comp__stat">
            <p className="q-comp__pct" dir="ltr">
              <b data-mat-count={pct}>{pct}</b>
              <span>%</span>
            </p>
            <p className="q-comp__cap">{t('of our range is aluminium')}</p>
            <p className="q-comp__sub mono">{t('{alu} of {n} products', { alu: stats.alu, n: stats.products })}</p>
          </div>

          <div className="q-comp__body">
            <div
              className="q-comp__bar"
              role="img"
              aria-label={t('{alu} of {n} products are aluminium', { alu: stats.alu, n: stats.products })}
            >
              {all.map((f) => (
                <span
                  key={f.id}
                  className={`q-comp__seg${f.alu ? ' is-alu' : ''}${LIGHT.has(f.tone) ? ' is-light' : ''}`}
                  data-fam={f.id}
                  style={{ flexGrow: f.count, '--tone': f.tone } as CSSProperties}
                >
                  {f.count / stats.products >= 0.06 && <b>{f.count}</b>}
                </span>
              ))}
            </div>
            <div className="q-comp__split mono" aria-hidden="true">
              <span style={{ flexGrow: stats.alu }}>{t('Aluminium')} · {stats.alu}</span>
              <span style={{ flexGrow: stats.other }}>{t('Other materials')} · {stats.other}</span>
            </div>

            <div className="q-comp__groups">
              {groups.map((g) => (
                <section className={`q-comp__group q-comp__group--${g.key}`} key={g.key} aria-label={g.title}>
                  <header className="q-comp__ghead">
                    <h3>{g.title}</h3>
                    <span className="mono">{g.count}</span>
                    {g.tag && <em className="mono">{g.tag}</em>}
                  </header>
                  <ul>
                    {g.list.map((f) => (
                      <li key={f.id}>
                        <a href={lh(`/products?family=${f.id}`)} data-fam={f.id}>
                          <i style={{ background: f.tone }} aria-hidden="true"></i>
                          <span>{f.short || f.name}</span>
                          <b>{f.count}</b>
                          <svg viewBox="0 0 24 24" aria-hidden="true">
                            <path d="M5 12h13M13 6l6 6-6 6" />
                          </svg>
                        </a>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </div>
        </div>

        <p className="q-sus__note mono">
          {t('Source: the Arifa Pack catalogue, {n} products.', { n: stats.products })}{' '}
          {t('Further sustainability commitments will be published here with their evidence.')}
        </p>
      </div>
    </section>
  );
}
