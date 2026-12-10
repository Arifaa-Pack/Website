# Arifa Pack website

The Arifa Pack site, rebuilt on the agreed stack:
**Next.js + React + TypeScript + Tailwind CSS**, with **Three.js (React Three Fiber), GSAP and Lenis** for 3D and motion, hosted on **Vercel**.

It looks and moves exactly like the approved prototype — the same pages, sections, 3D scenes, animations, assistant and styles — but the code is now organised the way a Next.js project is expected to be.

---

## Run it on your computer

You need [Node.js](https://nodejs.org) 20 or newer.

```bash
npm install          # once, to download the libraries
npm run dev          # start the site → open http://localhost:3000
```

Other commands:

| Command | What it does |
| --- | --- |
| `npm run build` | Builds the production site (also checks every TypeScript file for mistakes) |
| `npm start` | Runs the built site, exactly as Vercel will |
| `npm run typecheck` | Only the TypeScript check |
| `npm run lint` | Checks the code for common problems |

**Connecting the backend:** copy `.env.example` to `.env.local` and fill in the Kairox backend's address and keys. The assistant, the enquiry desk and (later) the content all run on the backend; without it the assistant shows as offline and enquiries go through the email app.

## Put it online (Vercel)

1. Push this folder to a GitHub repository.
2. On [vercel.com](https://vercel.com) → **Add New → Project** → pick the repository. Vercel recognises Next.js by itself; no settings to change.
3. **Settings → Environment Variables** → add the backend settings listed in `.env.example` (the assistant, enquiries and content all come from the Kairox backend).
4. Every push gets its own preview link; the main branch is the live site.

The prototype's old addresses (`/products.html`, `/about.html` …) forward automatically to the new ones (`/products`, `/about` …). So do the previous arifapack.com site's pages: `/8325.php` → `/products/ac-8325`, `/foil.php` → `/products?family=foil` and so on (`next.config.ts`, using `legacyPage` in `catalogue.json`). Nothing on this site links to the old site.

## Product pages

Every product has its own page, in English and Arabic: `/products/<id>` and `/ar/products/<id>` (for example `/products/ac-8325`). They are built at deploy time from `catalogue.json` (`src/app/(en)/products/[id]`, `src/views/product.tsx`, `src/sections/product/`), listed in `/sitemap.xml`, and carry Product data for Google. A product card in the catalogue is a link to its page; a plain click opens the quick view, which has a "View full details" link to the page.

## Error page and security headers

If a page ever crashes while loading, visitors get a branded "Something went wrong" page in their language, with Try again and links to Home and Products (`src/views/error.tsx`, with `error.tsx` in `src/app/(en)` and `src/app/(ar)/ar`). Every response also carries standard security headers (`next.config.ts` → `headers()`): no framing by other sites, no file-type guessing, a short referrer, https only, and camera, location and payment blocked (the microphone stays allowed for the assistant).

## Images

Photos are served as AVIF (smallest), with WebP for older browsers, and phones get smaller copies where it matters. After adding or replacing a photo in `public/images/…` or a poster in `public/media/posters/`, run:

```
npm run images
```

It makes the AVIF and smaller copies beside each file (`scripts/optimize-images.mjs`), and is safe to run again. In the pages, `<Picture>` (`src/components/site/Picture.tsx`) picks the right file for the browser and screen. Video posters are WebP; share images (what WhatsApp and LinkedIn show) are 1200 × 630 JPEGs in `public/images/og/`.

## Fonts

Archivo, IBM Plex Mono and IBM Plex Sans Arabic are served from the site itself (`public/fonts/`, declared in `src/styles/fonts.css`), not from Google, so text appears without waiting on a second connection. The family names are the same as before, so the CSS and the 3D scenes' painted text did not change. The files come from the open-source Fontsource packages (SIL Open Font License, `public/fonts/OFL.txt`).

## Video

Each factory clip in `public/media/clips/` has two sizes: `<name>.mp4` (1280 px) and `<name>-640.mp4` (640 px, about a third of the size). The page picks one by how wide the clip shows on the visitor's screen (`src/lib/clips.ts`), so small tiles and phones get the 640 px copy. Clips only download when they come near the screen. To add a clip, add both sizes; make the small one with:

```
ffmpeg -i <name>.mp4 -c:v libx264 -preset slow -crf 27 -vf scale=640:-2 -pix_fmt yuv420p -an -movflags +faststart <name>-640.mp4
```

## Page not found (404)

Any address the site doesn't have shows a branded 404 page with the header, footer and assistant, links back to Home, Products and Contact, and a link to each product family. It answers with a real 404 status and isn't indexed. Arabic addresses (`/ar/…`) get the Arabic version. Files: `src/views/notfound.tsx`, `src/styles/notfound.css`, `src/sections/notfound/start.ts`, `src/app/(en)/not-found.tsx` and `src/app/(ar)/ar/not-found.tsx`, with the `[...missing]` catch-alls beside them that send unknown addresses there.

---

## How the project is organised

```
arifa-pack-website/
├── public/                  Images and video, served as-is (/images/…, /media/…)
├── src/
│   ├── app/                 THE ADDRESSES — English in (en)/, Arabic in (ar)/ar/
│   │   ├── (en)/layout.tsx    the outer HTML of the English pages  (<html lang="en">)
│   │   ├── (en)/page.tsx      Home            → /          (and products/, about/, quality/, clients/, contact/)
│   │   ├── (ar)/layout.tsx    the outer HTML of the Arabic pages   (<html lang="ar" dir="rtl">)
│   │   ├── (ar)/ar/page.tsx   الرئيسية        → /ar        (and /ar/products, /ar/about …)
│   │   └── api/revalidate/, api/draft/   called by the backend's CMS (publish refresh, editor preview)
│   │
│   ├── views/               THE PAGES — one file per page, shared by both languages
│   │   └── home.tsx, products.tsx, about.tsx, quality.tsx, clients.tsx, contact.tsx
│   │
│   ├── i18n/                ARABIC — ar.ts (page text), ar-client.ts (text written by scripts)
│   │
│   ├── sections/            EACH PAGE'S PARTS — one folder per page
│   │   └── home/              Hero.tsx (what you see)  +  hero.ts (how it moves)
│   │                          … and start.ts, which starts that page's motion
│   │
│   ├── components/site/     PARTS ON EVERY PAGE — Nav, Menu, Footer, Loader, Assistant, PageShell
│   ├── motion/              SHARED MOTION — smooth scroll (Lenis), loader, reveals, nav (GSAP)
│   ├── three/               3D — SceneCanvas (React Three Fiber), quality settings, the scenes
│   ├── assistant/           THE VOICE ASSISTANT — what it says, hears and does
│   ├── data/                CONTENT — catalogue.json, clients.json, company details
│   ├── lib/                 Small helpers (browser checks, enquiry list, Ajman clock)
│   └── styles/              The stylesheets (tailwind.css + plain CSS, one file per page — plus Tailwind: see "Styling");
│                            site/ = on every page, catalogue/ = Products and product pages, each split by part
└── README.md                you are here
```

### The idea in one picture

```
 src/views/about.tsx             ← the page: lists its sections, title, description
                                   (src/app/(en)/about and src/app/(ar)/ar/about both show it)
   └── <PageShell page="about">  ← loader, nav, menu, footer, assistant around it
         <AboutStage/> <Reach/>…  ← src/sections/about/*.tsx: the HTML, built by React on the server
         <PageScripts/>           ← in the browser, runs src/sections/about/start.ts:
                                     smooth scroll + GSAP animations + 3D scenes on top of that HTML
```

React builds every page **on the server**, so pages open fast and Google can read every word and every product. Once in the browser, the page's `start.ts` brings it to life — the same motion code as the prototype, now in TypeScript.

---

## Where do I change…?

| I want to change… | Edit this |
| --- | --- |
| A product, a code or a pack size | `src/data/catalogue.json` (its page at `/products/<id>` updates on the next deploy) |
| A product photo | Put `public/images/catalogue/<product id>.webp` in place — it's picked up automatically |
| Phone numbers, email, address, opening hours | `src/data/site.ts` |
| The menu, header or footer links | `src/data/site.ts` |
| Client logos, industries, customer stories | `src/data/clients.json` (+ logos in `public/images/clients/`) |
| A page's title or Google description | the `metadataFor` at the top of `src/views/<page>.tsx` (Arabic: `src/i18n/ar.ts`) |
| Any Arabic wording | `src/i18n/ar.ts` (pages) or `src/i18n/ar-client.ts` (counters, buttons, the assistant) |
| The words in a section | `src/sections/<page>/<Section>.tsx` |
| How a section animates | `src/sections/<page>/<section>.ts` (lower-case file next to it) |
| Colours, spacing, fonts | `src/styles/site/base.css` (the `:root` variables at the top); fonts in `src/styles/fonts.css`; Tailwind names for them in `src/styles/tailwind.css` |
| 3D quality on weak phones | `src/three/quality.ts` |
| The assistant's connection to the backend | `src/lib/arifaApi.ts` (the 7 website endpoints), settings in `.env.example` |
| The site's connection to the CMS | `src/lib/arifaContent.ts` (the 9 reading endpoints) and `src/lib/content.ts` (what each page takes from them) |

### When the CMS is connected

Set `ARIFA_CONTENT_URL` (or `NEXT_PUBLIC_ARIFA_API_URL`, same backend) in `.env.local`. From then on, what the client team publishes in the CMS replaces the files above, and shows on the site within about a minute (`/api/revalidate`):

| On the site | From the CMS | Otherwise |
| --- | --- | --- |
| Products, families, product pages, footer categories | `GET /v1/content/products`, `/families` | `catalogue.json` |
| Phones, email, address, hours | `GET /v1/content/site` | `site.ts` |
| Section eyebrows, headings and intro lines (every section with a DOM id) | `GET /v1/content/pages/<page>` → block by `section_id` | the text in the section file |
| Page title and Google description | the page's `seo` | `metadataFor` in the view |
| Industries, client logos, stories | collections `industries`, `clients`, `stories` | `clients.json` |
| Directors (About) | collection `leadership` | `Leadership.tsx` |
| The seven checked stations (Quality) | collection `stations` | `CheckedLine.tsx` |
| Certificates (Quality) | collection `certificates` | none shown |
| sitemap.xml | `GET /v1/content/sitemap` | the pages + `catalogue.json` |
| Old-site addresses (e.g. `/8325.php`) | `GET /v1/content/redirects` (checked before a 404) | `next.config.ts` |

Anything the CMS leaves out, or a CMS that is down, falls back to the column on the right, so the site never goes blank. The section ids are a contract with the CMS and the assistant: never rename one. A product added in the CMS gets its page on its first visit, without a deploy.

---

## Arabic (/ar)

Every page exists twice: in English at `/products`, and in Arabic, right to left, at `/ar/products`. The header has an **EN | عربي** switch that keeps the visitor on the same page (filters and all). Google is told about both versions (`hreflang` on every page, both in `/sitemap.xml`).

How it works:

- The English text in the components is the key: `{t("Request a quote")}` shows "Request a quote" on English pages and `اطلب عرض سعر` on Arabic ones, looked up in **`src/i18n/ar.ts`**. Links go through `lh("/products")`, which adds `/ar` on Arabic pages.
- Text the browser scripts write (the Ajman clock, the catalogue counter, quick view, the enquiry desk, the assistant) uses `tc()` and **`src/i18n/ar-client.ts`**.
- The catalogue and clients content (`catalogue.json`, `clients.json`) is translated as it's read: product names, families, pack sizes. Codes and numbers stay as they are.
- Right-to-left layout comes from `<html dir="rtl">`; the few things that need help (Arabic font, no letter-spacing, arrows, phone numbers, the about-page 3D, sideways tracks) are in **`src/styles/rtl.css`**.
- The assistant speaks and listens in Arabic on `/ar` (browser voices permitting), understands Arabic product words, and with an API key Claude answers in Arabic.
- Adding new English text? Wrap it in `t("…")` and add the Arabic to `src/i18n/ar.ts` — anything without an entry simply stays in English.

The enquiry email that reaches the packaging team keeps its English field labels, so the team reads every enquiry the same way.

---

## The stack, file by file

| Part | Technology | Where it lives |
| --- | --- | --- |
| Language | **TypeScript** | every `.ts` / `.tsx` file. Content shapes (products, families, clients…) are in `src/data/types.ts`. |
| Interface | **React** | `.tsx` files. Shared parts — header, product card, quick view, family panels — are written once and reused. |
| Framework | **Next.js** (App Router) | `src/app/`. Pages are pre-built at deploy time; the assistant runs as a server route. |
| 3D | **Three.js** with **React Three Fiber** | `src/three/`. `SceneCanvas.tsx` puts each 3D canvas on the page; `quality.ts` lowers quality on weak phones in one place. |
| Animation | **GSAP** (ScrollTrigger, SplitText, Flip, DrawSVG, ScrambleText) | `src/motion/` and the `*.ts` files in `src/sections/`. |
| Smooth scroll | **Lenis** | `src/motion/smoothScroll.ts` |
| Hosting | **Vercel** | nothing to configure — see "Put it online". |

### How the 3D works

Each 3D area on a page is a `<SceneCanvas name="…" />` (React Three Fiber). It creates the WebGL renderer with that scene's settings from `src/three/quality.ts` — pixel density, antialiasing — so **"lower quality on weak phones" is one decision for the whole site**. The page's script then builds the hand-tuned Three.js scene (`src/three/scenes/`) on that renderer and draws it on GSAP's clock, so 3D and scrolling never drift apart. Without WebGL, each section shows its photo/film fallback, as before.

| Scene | Page | File |
| --- | --- | --- |
| Dots that become products | Home hero, About | `three/scenes/DotField.ts` |
| The press forming a container | Home · The line | `three/scenes/PressScene.ts` |
| Factory folding into the world map | About · Reach | `three/scenes/ReachScene.ts` |
| The delivery town | Clients | `three/scenes/DeliveryScene.ts` |

### Moving between pages

Links between pages are ordinary links (a full page load), on purpose: the loader's curtain plays between pages and the assistant carries the conversation from one page to the next — exactly as approved in the prototype.

---

## What changed from the prototype

* **Vite + HTML pages → Next.js + React.** Each `.html` page is now `src/app/<page>/page.tsx`, split into one component per section. The `partials/` (loader, nav, footer, assistant) are React components in `src/components/site/`.
* **Build scripts → React components.** The old `build/renderCatalogue.js` and `build/renderClients.js` (which wrote product cards and client logos into the HTML) are now components such as `ProductCard.tsx`, `ProductGrid.tsx`, `RouteStops.tsx`.
* **JavaScript → TypeScript.** All code is TypeScript and checked on every build.
* **3D canvases → React Three Fiber**, with the quality settings in one place (`src/three/quality.ts`).
* **The assistant's endpoint** (`build/assistantApi.js`, dev-server only) is now a real server route (`src/app/api/assistant/route.ts`), so the live AI works in production on Vercel too.
* **Addresses:** `/products.html` → `/products` and so on (old addresses redirect).
* **Removed unused code** from the prototype that no page loaded: an earlier hero (`HeroOrbit`, `heroPhotography`, `heroStudio`, `leafMark`), an earlier line scene (`FormingLine`), an unused hero conversation (`heroVoice`) and its styles.
* Second clean-up pass: 15 unused functions and constants, about 50 lines of CSS for an old hero and quote form that no page shows, and 21 media files no page loads (17.6 MB — moved to `_unused-assets/`, which is not served or committed; delete it once you're happy).
* Company details and navigation links are now in one file (`src/data/site.ts`) instead of repeated in each page.

## Styling: Tailwind CSS + the prototype's CSS

The site uses **Tailwind CSS v4** (`src/styles/tailwind.css`, set up through `postcss.config.mjs`) side by side with the approved prototype's own CSS (`src/styles/…`, one file per page).

* **New parts and pages: use Tailwind classes.** The brand is built in: `bg-navy`, `text-leaf`, `bg-ink`, `text-paper`, `font-sans` (Archivo), `font-mono` (IBM Plex Mono), `font-ar` (IBM Plex Sans Arabic), `max-w-site` (1720 px), and the site's screen sizes `max-phone:` (up to 720 px), `max-tablet:` (up to 1100 px), `phone:` and `tablet:` (from 721 / 1101 px). Arabic: `rtl:` and `ltr:`, or logical classes such as `ps-4` / `me-2`.
* **Existing sections keep their CSS.** The page scripts find them by class name and switch states on them in about 170 places, and many effects run through CSS variables (`--lvl`, `--p`, `--mx`). A section can move to Tailwind when it is next reworked, checked in English and Arabic.
* **No Tailwind reset.** Tailwind's "preflight" is left out, because `src/styles/site/base.css` already sets the base styles; the approved look did not change.
* **The site's own CSS wins.** Tailwind sits in CSS layers, so where both style the same element the plain CSS applies. Put Tailwind classes on new markup, not on top of a prototype class.

## Before launch

* `src/data/clients.json` is **sample content** (logos, industries, stories) and shows "Sample" tags until replaced with approved material.
* TypeScript runs in standard mode (`tsconfig.json`). Turning on `"strict": true` later will ask for more detailed types in the animation and 3D code.
