/*
  Data the browser-side scripts need, written into the page as JSON by the server:
  · #family-data    — the assistant's vocabulary (every family and its product count), on every page
  · #catalogue-data — the catalogue, for filtering, the quick view and the enquiry desk
  · #product-refs   — every product's number, page and name, on every page: the assistant turns a product
                      number in her reply ("our 83120 containers") into a link to its page
*/
import { getCatalogue, getClientCatalogue, getFamilyInfo } from '@/data/catalogue';

const json = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c');

export function FamilyData() {
  const refs = getCatalogue().products.filter((p) => p.ref).map((p) => [p.ref, p.url, p.name, p.qty || '']);
  return (
    <>
      <script id="family-data" type="application/json" dangerouslySetInnerHTML={{ __html: json(getFamilyInfo()) }} />
      <script id="product-refs" type="application/json" dangerouslySetInnerHTML={{ __html: json(refs) }} />
    </>
  );
}

export function CatalogueData() {
  return <script id="catalogue-data" type="application/json" dangerouslySetInnerHTML={{ __html: json(getClientCatalogue()) }} />;
}
