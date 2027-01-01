# OrderFlow

**The last one is sold once.** OrderFlow takes the orders of a small shop, reserves the goods, and never promises a piece that isn't on the shelf. And it can explain every number in the storage.

<a href="https://orderflow-rho-tawny.vercel.app"><img src="docs/live.svg" alt="Open the live site" width="330"></a>

*It can need a few seconds to load when nobody was there for a while. The demo needs no account.*

![The start page: fifty buyers want the last piece, one of them got it](docs/images/start.webp)

The button on the start page sends 50 real orders for one piece to PostgreSQL in the same moment. One is confirmed, 49 are saved and wait. Beside it stands what the usual "look first, then write" does on the same server.

## What it does

- **Reserve all or nothing.** An order is confirmed when every piece is free, and the goods are reserved in the same transaction. When something is missing it waits, and gets the goods by itself when they arrive.
- **Why 82?** The stock is never typed. It is the sum of movements: received, reserved, released, sold, returned, counted. Each one knows who, when and why.
- **Pack with the phone.** The camera reads EAN and Code 128 in the browser. A wrong piece or one too many is refused, and the parcel can only be closed complete. Hand scanners work too.
- **Know the day it runs out.** A forecast with a range, and one list per supplier of what to buy, with the calculation beside it.
- **Import without fear.** CSV and Excel are tried out in the real database and taken back. You see what would happen and which rows are wrong.
- **Ctrl K** finds orders, products, customers and pages, and a short guide shows a new person around.
- **Works with others.** In [LoomStock](https://github.com/lindihyseni7-svg/loomstock) a WhatsApp order is packed by OrderFlow over its API, and [InvoiceFlow](https://github.com/lindihyseni7-svg/invoiceflow) reads the bill.
- **Orders** as a board or a list, returns with a count of what is still good, letters to customers, labels to print, reports, roles, invitations, a history, CSV and Excel exports, and an API for a shop.

| | |
|---|---|
| ![Board](public/shots/board.webp) | ![A product](public/shots/product.webp) |
| ![What to buy](public/shots/buying.webp) | ![An import with mistakes](public/shots/import.webp) |
| ![Overview](docs/images/overview.webp) | ![Reports](docs/images/reports.webp) |

<img src="public/shots/pack.webp" alt="Packing on a phone" width="300">

## How it works

```mermaid
stateDiagram-v2
  [*] --> New
  New --> Confirmed: everything is free → reserve
  Confirmed --> Processing
  Processing --> Ready: every piece scanned
  Ready --> Shipped: pieces leave the stock
  Shipped --> Delivered
  Shipped --> Returned
  Delivered --> Returned: good pieces go back
  New --> Cancelled
  Confirmed --> Cancelled: release
  Processing --> Cancelled: release
  Ready --> Cancelled: release
```

**One way to change the stock.** The app only inserts a row into `movements`. A trigger adds it to the product and writes down what was there afterwards. Another trigger refuses every direct change of a stock or of an old movement, and a check refuses a stock below zero or below what is reserved. A bug in the app can't get around that.

**Many buyers at once.** The products of an order are locked in the same order every time (`select … for update`, sorted by id), so two orders with the same goods wait for each other instead of blocking each other.

**The forecast.** The average of the last 90 days, where a day counts half after three weeks. The range comes from how much the days differ. A purchase is suggested when the free goods don't last for the time of the delivery plus a reserve.

| Folder | What is in it |
|---|---|
| `core/` | Status rules, money, forecast, barcodes, reading of tables. Pure functions |
| `server/` | Database, stock, orders, deliveries, files, accounts, API |
| `components/`, `app/` | The pages |
| `e2e/` | Tests in a real browser |

**Built with** TypeScript, Next.js 16, React 19, Tailwind CSS 4, PostgreSQL 16, zxing-wasm, Vitest and Playwright.

## The database

```mermaid
erDiagram
  workspaces ||--o{ users : has
  workspaces ||--o{ products : sells
  suppliers ||--o{ products : delivers
  customers ||--o{ orders : places
  orders ||--|{ order_items : contains
  products ||--o{ order_items : "is in"
  suppliers ||--o{ purchases : gets
  purchases ||--|{ purchase_items : contains
  products ||--o{ movements : "is the sum of"
  orders ||--o{ movements : causes
  purchases ||--o{ movements : causes
  orders ||--o{ letters : writes
  orders ||--o{ events : remembers
```

The schema is in [`server/migrations`](server/migrations) and is applied at the start.

## Run it

With Docker:

```bash
docker compose up --build
```

Without Docker you need Node 22 and PostgreSQL:

```bash
cp .env.example .env
npm install
npm run dev
```

Then open <http://localhost:5080> and click **Open the demo**. The demo is a made-up shop with 90 days behind it. It belongs to you alone and is deleted after a day.

| Variable | |
|---|---|
| `DATABASE_URL` | Needed. PostgreSQL |
| `SITE_URL` | The address of the site, for links in e-mails |
| `SMTP_URL`, `MAIL_FROM` | Optional. Without them, letters are written but not sent |

## Tests

```bash
npm run check && npm run lint
npm test          # needs TEST_DATABASE_URL or a local database "orderflow_test"
npm run build && npm start
npm run e2e       # while the app is running
```

The tests run against a real PostgreSQL. Among other things they check that

- 50 orders for one piece give exactly one confirmed order,
- the database refuses a direct change of the stock and of the history,
- after a whole life of orders, returns and counts, the sum of the movements is still the stock,
- the real day a product runs out lies inside of the forecast range in more than 76% of 400 simulated shops with steady sales,
- a barcode drawn by OrderFlow is read by the camera of the browser (a film takes the place of the camera),
- every page passes axe and fits on a phone.

## The API

Make a key in the settings, then:

```bash
curl -H "Authorization: Bearer of_..." -H "Content-Type: application/json" \
  -d '{"externalId": "5001", "customer": {"name": "Ana", "email": "ana@example.com"}, "items": [{"sku": "MUG-01", "quantity": 2}]}' \
  http://localhost:5080/api/orders
curl -H "Authorization: Bearer of_..." "http://localhost:5080/api/products?stock=low"
```

The same `externalId` sent twice is still one order. All routes stand in one table in [`server/api.ts`](server/api.ts), each with the role that is needed.

## Security

- Passwords with scrypt. Of sessions, links and API keys only a hash is stored.
- Every query is limited to the workspace of the person, and the server checks the role on every route.
- Limits for logins, demos, imports and the race, a strict Content Security Policy, and requests from other websites are refused.
- Cells in exports that begin like a formula are made harmless.
- The picture of the camera never leaves the device.

## Put it online

`render.yaml` describes a free web service on [Render](https://render.com). Create it as a Blueprint and set `DATABASE_URL`, for example from [Neon](https://neon.tech). It is only deployed after the tests are green.

It also runs on [Vercel](https://vercel.com): import the repository and set `DATABASE_URL`, best the pooled address of Neon. `vercel.json` sets the region. There is no server between two visits there, so cleaning up happens after an answer, at most every ten minutes.

## What it can't do

- One storage per shop and one currency. No tax, no invoices, no serial numbers or expiry dates.
- No direct connection to Shopify, WooCommerce or a courier. Orders come by API or file, and tracking numbers are typed.
- The forecast doesn't know seasons or campaigns.
- The camera needs https (or localhost). Moving cards on the board works with a mouse; on a phone the button on the card does the same.
- The limits for logins and demos are counted in memory. With several servers, as on Vercel, each one counts for itself.
- On a free server the first visit after a break takes up to a minute.

MIT License. A portfolio project by [Arlind Hyseni](https://arlindhyseni.online), computer science student in Prishtina.
