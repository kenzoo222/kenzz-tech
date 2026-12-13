# Kenzz Tech

لابتوبات مستوردة. الموقع العام + لوحة إدارة عربية محمولة + تسجيل الطلبات في D1.

Static shop page plus Cloudflare Pages Functions, one D1 database (`kenzz-tech`).

## Layout

- `site/` — the deployable assets: `index.html` (public shop), `admin/` (dashboard),
  `photos/`, `logo.png`, `og-image.jpg`, `_headers`.
- `functions/api/` — the API. Pages Functions routing, one file per path:
  - `products.js` — public catalogue (`GET /api/products`)
  - `orders.js` — public order capture (`POST /api/orders`)
  - `admin/status.js`, `admin/setup.js`, `admin/login.js`, `admin/logout.js` — auth
  - `admin/catalog.js` — products + photo library for the dashboard
  - `admin/products/index.js`, `admin/products/[id].js`, `admin/reorder.js` — product editing
  - `admin/orders/index.js` — order list (`GET /api/admin/orders?q=&status=&from=&to=`)
  - `admin/orders/[id].js` — change one order's status (`PATCH`)
  - `admin/orders/export.js` — CSV of the matching orders (`GET /api/admin/orders/export`)
  - `_lib/core.js` — JSON helpers, PBKDF2 password hashing, signed session cookie,
    same-origin guard, rate limiting. `_lib/products.js` — field rules, photo library,
    `listAll()`.
- `migrations/` — D1 schema. `0001_catalogue.sql` (products, users, settings,
  auth_attempts), `0002_orders.sql` (orders).

No `_routes.json` is needed: `functions/` only defines the `/api/*` paths, and
everything else is served as a static asset.

## Deploy

```bash
npx wrangler pages deploy --commit-dirty=true
```

The project needs one Pages secret, `SESSION_SECRET` (any long random string). It
signs the admin session cookie; changing it signs the owner out.

```bash
npx wrangler pages secret put SESSION_SECRET --project-name kenzz-tech
```

Apply the schema to the live database once per migration:

```bash
npx wrangler d1 execute DB --remote --file migrations/0001_catalogue.sql
npx wrangler d1 execute DB --remote --file migrations/0002_orders.sql
```

## Admin

`/admin` is Arabic, mobile-first, and noindex. First visit asks for the one-time
activation code plus an email and password; after that it is email + password.
Passwords are PBKDF2-SHA256 (`pbkdf2$<iterations>$<salt>$<hash>`, base64), and the
activation code is stored only as a hash in `settings.activation_hash`. Both live in
D1, so a redeploy never touches them.

Tabs: **اللابتوبات** (products: add, edit, hide/show, reorder, delete, photo picker)
and **الطلبات** (orders).

## Orders

The shop page saves an order to D1 *before* it opens WhatsApp:

1. `index.html` validates the form exactly as before, then fires
   `POST /api/orders` (keepalive fetch, 3s cap, failures ignored) and opens the same
   prefilled WhatsApp message it always did. A failed save never blocks the customer.
2. `POST /api/orders` is unauthenticated but validated: name, Egyptian mobile
   (`01[0125]xxxxxxxx`), address (10+ chars), email, payment `cash`/`instapay`, and
   1–12 items with quantity 1–20. Prices, names and specs are read from `products`,
   never from the page, so a tampered payload cannot change the total. It is rate
   limited per IP (12 orders / 15 min, via `auth_attempts`) and same-origin only.
3. Each order stores a snapshot of the items (`items` JSON: name, specs, price, qty),
   a readable `items_summary`, the total, status (`new`/`confirmed`/`delivered`/
   `cancelled`) and a `KT-00001` style code.
4. The dashboard's الطلبات tab lists newest first, searches by name or phone, filters
   by status and by Cairo-local date range, opens one order to change its status, and
   downloads the matching orders as CSV (UTF-8 BOM, so Excel shows Arabic correctly).

## Notes

- Prices are whole Egyptian pounds; the public page keeps its own built-in product
  list as a fallback if `/api/products` is unreachable.
- The dashboard reads `photos` from `_lib/products.js`, so a new photo has to be
  added there and in `site/photos/`.
