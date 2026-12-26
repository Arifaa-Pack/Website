/*
  A product's own page: the photo, what it is, its code and packing, and what to do next
  (add it to the enquiry list, or ask for a quote). Everything here comes from catalogue.json
  through src/data/catalogue.ts. The "Add to enquiry list" button is wired in
  src/sections/product/start.ts.
*/
import { neighbours } from '@/data/catalogue';
import type { Product } from '@/data/types';
import { isAr, lh, t } from '@/i18n';
import { Picture } from '@/components/site/Picture';
import legacy from '@/data/specs.json';

/** "1000", "1,000" or "20 units" -> "1,000" / "20"; null when the text is more than a number */
function count(v: string | null | undefined): string | null {
  const m = /^\s*(\d[\d,\s]*)\s*(units?|pcs|pieces)?\s*$/i.exec(v || '');
  const n = m ? Number(m[1].replace(/[,\s]/g, '')) : NaN;
  return Number.isFinite(n) && n > 0 ? n.toLocaleString('en-US') : null;
}

/** "144L × 122W × 50H" -> [["144","Length"],["122","Width"],["50","Height"]]; "Ø 190 × 47H" -> Diameter, Height.
    null when a part doesn't read as a number with a letter (then the size shows as written) */
function sizeParts(v: string): [string, string][] | null {
  const name: Record<string, string> = { L: 'Length', W: 'Width', H: 'Height' };
  const parts = v.split(' × ').map((x) => {
    const m = /^(Ø\s*)?(\d+(?:\.\d+)?)\s*([LWH])?$/.exec(x.trim());
    if (!m) return null;
    if (m[1]) return [m[2], 'Diameter'] as [string, string];
    return m[3] ? ([m[2], name[m[3]]] as [string, string]) : null;
  });
  return parts.every(Boolean) ? (parts as [string, string][]) : null;
}

export function ProductDetail({ p }: { p: Product }) {
  const title = `${p.ref} ${p.name}`;
  const { prev, next } = neighbours(p);
  // arrows follow the reading direction: right to left on /ar
  const [back, fwd] = isAr() ? ['→', '←'] : ['←', '→'];
  // the specification from the old arifapack.com page of this product (src/data/specs.json): its type, sizes,
  // lid, material, brand and origin. Brand and origin go last; the words are translated on /ar, the sizes not
  const spec = (legacy.products as Record<string, { rows: string[][]; packing?: string }>)[p.id];
  const specRows = (spec?.rows || []).map(([k, v]) => [t(k), /\d/.test(v) ? v : t(v)] as [string, string]);
  const tail = specRows.filter(([k]) => k === t('Brand') || k === t('Country of origin'));
  // the sizes (container, lid, platter…), drawn as their own panel beside the photo: one tile per measurement
  const sizes = (spec?.rows || []).filter(([k]) => / size$/.test(k)).map(([k, v]) => ({ label: t(k), value: v, parts: sizeParts(v) }));
  const type = spec?.rows.find(([k]) => k === 'Product type')?.[1];
  const packing = p.qty || spec?.packing || t('On request');
  // the full specification, in two cards: what it is made of and measures (spec), and what it is (about)
  const specList: [string, string][] = [
    [t('Catalogue code'), p.code && p.code !== '—' ? p.code : t('On request')],
    [t('Packing'), packing],
    ...specRows.filter((r) => !tail.includes(r)),
  ];
  const about: [string, string][] = [
    [t('Product'), title],
    [t('Family'), p.familyName],
    [t('Range'), p.range === 'self' ? t('Arifa self range') : t('Trade')],
    ...tail,
  ];
  // the CMS's details (src/data/catalogue.ts): each row only when it is filled in
  const d = p.details || {};
  const SPEC: [keyof NonNullable<typeof d.specs>, string][] = [
    ['material', 'Material'], ['capacity', 'Capacity'], ['dimensions', 'Dimensions'], ['thickness', 'Thickness'],
    ['colours', 'Colours'], ['lid_options', 'Lid options'],
  ];
  SPEC.forEach(([k, label]) => { const v = d.specs?.[k]; if (v && String(v).trim() && !specList.some(([x]) => x === t(label))) specList.push([t(label), String(v).trim()]); });
  // #282 / #284: a unit is the ERP pack ("1 unit = 1,000 pcs"); a carton is only the shipping carton ("20 units
  // per shipping carton"). The CMS keeps the pieces in one unit as pieces_per_carton; a value that is not a plain
  // number is shown as the editor wrote it.
  const pieces = count(d.specs?.pieces_per_carton);
  if (pieces) specList.push([t('One unit'), t('1 unit = {n} pcs', { n: pieces })]);
  else if (d.specs?.pieces_per_carton?.trim()) specList.push([t('One unit'), d.specs.pieces_per_carton.trim()]);
  const units = count(d.specs?.units_per_carton);
  if (units) specList.push([t('Shipping carton'), t('{n} units per shipping carton', { n: units })]);
  else if (d.specs?.units_per_carton?.trim()) specList.push([t('Shipping carton'), d.specs.units_per_carton.trim()]);
  const suits = (['oven', 'microwave', 'freezer'] as const).filter((k) => d.suitability?.[k]).map((k) => t(k[0].toUpperCase() + k.slice(1)));
  if (suits.length) about.push([t('Suitable for'), suits.join(' · ')]);
  if (d.applications?.length) about.push([t('Used for'), d.applications.join(', ')]);
  if (d.moq) about.push([t('Minimum order'), d.moq]);
  return (
    <section className="pd" id="product" data-theme="light">
      <div className="wrap">
        <nav className="pd__crumbs mono" aria-label={t('Breadcrumb')}>
          <a href={lh('/products')} data-hover-line="">
            {t('Products')}
          </a>
          <span aria-hidden="true">/</span>
          <a href={lh(`/products?family=${p.family}`)} data-hover-line="">
            {p.familyName}
          </a>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{p.ref}</span>
        </nav>

        <div className="pd__grid">
          <figure className="pd__media">
            {p.img ? (
              <Picture src={p.img} alt={title} width={720} height={474} decoding="async" fetchPriority="high" />
            ) : (
              <div className="pd__pending">
                <span>{p.ref}</span>
                <small className="mono">{t('Photo to follow')}</small>
              </div>
            )}
          </figure>

          <div className="pd__info">
            <p className="pd__ref">{p.ref}</p>
            <h1 className="pd__title">{p.name}</h1>
            {d.description && <p className="pd__desc">{d.description}</p>}
            {p.range === 'self' && <span className="pd__tag mono">{t('Arifa self range')}</span>}

            {/* at a glance: code, packing and shape across the top of one card, then the sizes, a row per part
                (container, lid…) with each measurement as a number over what it measures */}
            <div className="pd__card">
              <dl className="pd__facts">
                <div>
                  <dt className="mono">{t('Catalogue code')}</dt>
                  <dd>{p.code && p.code !== '—' ? p.code : t('On request')}</dd>
                </div>
                <div>
                  <dt className="mono">{t('Packing')}</dt>
                  <dd>{packing}</dd>
                </div>
                {type && (
                  <div>
                    <dt className="mono">{t('Product type')}</dt>
                    <dd>{t(type)}</dd>
                  </div>
                )}
              </dl>
              {sizes.length > 0 && (
                <div className="pd__sizes">
                  {sizes.map((z) => (
                    <div className="pd__size" key={z.label}>
                      <p className="pd__size-k mono">{z.label}</p>
                      {z.parts ? (
                        <ul className="pd__size-v">
                          {z.parts.map(([n, what], i) => (
                            <li key={i}>
                              {i > 0 && <i aria-hidden="true">×</i>}
                              <span>
                                <b>{what === 'Diameter' ? `Ø ${n}` : n}</b>
                                <small className="mono">{t(what)}</small>
                              </span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="pd__size-plain">{z.value}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {d.datasheet && (
              <a className="link mono pd__sheet" href={d.datasheet} target="_blank" rel="noopener">
                {t('Download the datasheet')} ↗
              </a>
            )}

            <div className="pd__actions">
              <button
                className="btn btn--ink"
                type="button"
                aria-pressed="false"
                data-pd-enquire=""
                data-id={p.id}
                data-ref={p.ref}
                data-name={p.name}
                data-code={p.code}
                data-img={p.img || ''}
                data-family-name={p.familyName}
              >
                <span className="btn__text" data-text={t('Add to enquiry list')}>
                  {t('Add to enquiry list')}
                </span>
              </button>
              <a className="btn btn--leaf" href={lh('/contact')} data-magnetic="">
                <span className="btn__text" data-text={t('Request a quote')}>
                  {t('Request a quote')}
                </span>
                <span className="btn__icon">
                  <svg viewBox="0 0 24 24">
                    <path d="M5 12h13M13 6l6 6-6 6" />
                  </svg>
                </span>
              </a>
            </div>
            <p className="pd__listed mono" data-pd-listed="" hidden>
              {t('In your enquiry list. Request a quote and it comes with you.')}
            </p>

            {/* the other version of this product: its packet pack (old sr-… page), or the carton it packs */}
            {(p.pack || p.trade?.length) ? (
              <div className="pd__pack">
                <p className="mono pd__pack-k">{p.pack ? t('Also in the Arifa self range') : t('Trade carton')}</p>
                {(p.pack ? [p.pack] : p.trade!).map((o) => (
                  <a key={o.id} className="pd__pack-link" href={o.url}>
                    {/* phone: just "Self range · 10 pcs × 100 pkt →" (mobile.css) */}
                    <span className="mono pd__pack-tag">{p.pack ? t('Self range') : t('Trade carton')}</span>
                    <span className="mono pd__pack-code">{o.code}</span>
                    <span><span className="pd__pack-name">{o.ref} {o.name} · </span>{o.qty}</span>
                    <span aria-hidden="true">{fwd}</span>
                  </a>
                ))}
              </div>
            ) : null}
          </div>
        </div>

        {/* the full specification, every detail from the old product page, in two cards: the specification on
            one side (code, packing, shape, sizes, material), the product on the other (what, family, range, brand) */}
        <div className="pd-spec">
          {([['Specification', specList], ['Product details', about]] as [string, [string, string][]][]).map(([head, list]) => (
            <section className="pd-spec__col" key={head} aria-label={t(head)}>
              <h2 className="pd-spec__title">{t(head)}</h2>
              <dl className="pd-spec__list">
                {list.map(([k, v]) => (
                  <div key={k}>
                    <dt className="mono">{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>

        {/* previous / next product, across the page once the specification has been read */}
        <nav className="pd__steps mono" aria-label={t('More products')}>
          {prev ? (
            <a href={prev.url} rel="prev" data-hover-line="">
              {back} {prev.ref}
            </a>
          ) : (
            <span />
          )}
          <a href={lh('/products')} data-hover-line="">
            {t('All products')}
          </a>
          {next ? (
            <a href={next.url} rel="next" data-hover-line="">
              {next.ref} {fwd}
            </a>
          ) : (
            <span />
          )}
        </nav>
      </div>
    </section>
  );
}
