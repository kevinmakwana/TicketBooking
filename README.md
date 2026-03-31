# Hopp — Ticket booking & checkout (take-home)

Node.js + TypeScript API (Express + Prisma + PostgreSQL), React checkout (Next.js + Tailwind). Hardcoded user id `demo-user` (no auth). Payment is simulated (2s delay, ~80% success).

**Contents:** [Prerequisites](#prerequisites) · [Run with Docker](#run-with-docker-full-stack-in-containers) · [Run locally](#run-locally-node-on-your-machine) · [Troubleshooting](#troubleshooting) · [Currency](#currency) …

## Prerequisites

| Requirement | Notes |
|---------------|--------|
| **Git** | Clone this repository. |
| **Node.js 20+** | Required for the [local](#run-locally-node-on-your-machine) workflow and for `npm` scripts. |
| **npm** | Used for workspaces (`package.json` at repo root). Comes with Node. |
| **Docker Desktop** (or Docker Engine + Compose plugin) | Required only for the [Docker](#run-with-docker-full-stack-in-containers) workflow, or for running **only Postgres** during local dev (`docker compose up -d db`). |

You do **not** need a global `prisma` CLI; it is installed in `backend/` as a dev dependency.

---

## Run with Docker (full stack in containers)

Use this path if you want the database, API, and Next.js app to run entirely in Docker with no local Node processes for the app (except the browser).

### 1. Clone the repository

```bash
git clone <repository-url>
cd <repository-directory>
```

All `docker compose` and `docker compose build` commands below must be run from this **repository root** (where `docker-compose.yml` and the root `package-lock.json` live). The build context must include the lockfile for npm workspaces.

### 2. Build and start services

```bash
docker compose up --build -d
```

- **`-d`** runs containers in the background. Omit it to stream logs in the foreground.
- Compose waits for Postgres to be healthy, then starts the backend (which runs `prisma migrate deploy` before `node dist/index.js`), then the frontend after the backend is healthy.

### 3. Seed demo data

Required **on first run** and again anytime you wipe the database volume (`docker compose down -v`).

```bash
docker compose exec backend npm run db:seed
```

Equivalent: `docker compose exec backend npx tsx prisma/seed.ts` (working directory in the container is `/app/backend`).

### 4. Open the application

| Service | URL |
|---------|-----|
| **Web app** | [http://localhost:3000](http://localhost:3000) |
| **API** | [http://localhost:4000](http://localhost:4000) |
| **Health check** | [http://localhost:4000/health](http://localhost:4000/health) |

Example:

```bash
curl -s http://localhost:4000/health
```

Expect JSON like `{"ok":true,"prisma":{"eventCancellationDbColumn":"cancellation_fee_flat_paise"}}`. If `eventCancellationDbColumn` shows `cancellation_fee_flat_cents`, you are not running the current Prisma client (see [Troubleshooting](#troubleshooting)).

**Postgres** (from the host): `localhost:5432`, user `postgres`, password `postgres`, database `hopp`.

### 5. How Docker wiring works

- **`docker-compose.yml`** sets `DATABASE_URL` for the backend to the `db` service.
- **Frontend:** `INTERNAL_API_URL=http://backend:4000` is for **Next.js server-side** fetches (RSC / server components). The **browser** uses `NEXT_PUBLIC_API_URL` (build arg default `http://localhost:4000` in `frontend/Dockerfile`), so the client talks to the API on your machine’s port 4000.

### 6. Useful Docker commands

```bash
# Stop containers (keeps database volume)
docker compose down

# Stop and delete the Postgres volume (fresh DB next time)
docker compose down -v

# Rebuild images without cache after pulling code changes
docker compose build --no-cache

# Rebuild only the backend, then restart it
docker compose build --no-cache backend && docker compose up -d backend

# Follow backend logs
docker compose logs -f backend
```

UI changes in Docker use a production `next build` inside the image — **no hot reload**. Rebuild the frontend image after frontend edits, or run the frontend locally (`npm run dev -w frontend`) while keeping the API in Docker.

---

## Run locally (Node on your machine)

Use this path if you want hot reload for the API and/or frontend and are comfortable running Node processes on the host. You still need **PostgreSQL** (easiest: only the DB in Docker).

### 1. Clone and install dependencies

```bash
git clone <repository-url>
cd <repository-directory>
npm install
```

At the root, `npm install` installs **backend** and **frontend** workspaces and runs `scripts/postinstall.cjs`, which runs **`prisma generate`** for the backend **when** `backend/package.json` exists. That creates `backend/src/generated/prisma` (that folder is gitignored — do not commit it).

### 2. Start PostgreSQL

**Option A — Docker only for the database** (recommended):

```bash
docker compose up -d db
```

Wait until `docker compose ps` shows `db` as healthy (or `docker compose logs db` until ready).

**Option B — Your own Postgres:** Create a database and user, then set `DATABASE_URL` in `backend/.env` (see step 3) to match.

### 3. Backend environment file

```bash
cp backend/.env.example backend/.env
```

Edit `backend/.env` if needed. For Postgres from step 2A, the default in `.env.example` is usually correct:

`postgresql://postgres:postgres@localhost:5432/hopp?schema=public`

### 4. Migrate and seed the database

From the **repository root**:

```bash
npm run db:migrate
npm run db:seed
```

Or from `backend/`:

```bash
cd backend
npm run db:migrate
npm run db:seed
```

`db:migrate` runs Prisma migrate **dev** against your `DATABASE_URL`. `db:seed` runs `backend/prisma/seed.ts`.

### 5. Frontend environment file

```bash
cp frontend/.env.local.example frontend/.env.local
```

The default `NEXT_PUBLIC_API_URL=http://localhost:4000` is correct if the API listens on port 4000 locally.

### 6. Run the app (choose one)

**Option A — Both services from the repo root** (uses `concurrently`):

```bash
npm run dev
```

This runs `npm run dev -w backend` and `npm run dev -w frontend` together.

**Option B — Two terminals**

Terminal 1 — API:

```bash
cd backend
npm run dev
```

Terminal 2 — web:

```bash
cd frontend
npm run dev
```

### 7. Local URLs

| Service | URL |
|---------|-----|
| **Web app** | [http://localhost:3000](http://localhost:3000) |
| **API** | [http://localhost:4000](http://localhost:4000) |
| **Health** | [http://localhost:4000/health](http://localhost:4000/health) |

### 8. Prisma client (local)

The backend uses a **custom output** for the Prisma client: `backend/src/generated/prisma` (see `backend/prisma/schema.prisma`). After **pulling** changes that touch the Prisma schema, run from the repo root:

```bash
npm run db:generate
```

`npm run build -w backend` runs `prisma generate` before TypeScript compile and copies the client into `backend/dist/generated/` for production builds.

---

## Troubleshooting

| Issue | What to do |
|-------|------------|
| **`cancellation_fee_flat_cents` / schema mismatch errors** | Something on **port 4000** is an **old** API process. Run `lsof -iTCP:4000 -sTCP:LISTEN` — if a local `node` is listening, stop it (`kill <pid>`), then use **either** Docker **or** local `npm run dev` for the backend, not both. Verify [`/health`](http://localhost:4000/health) shows `eventCancellationDbColumn`: `cancellation_fee_flat_paise`. |
| **`No workspaces found` during `npm ci` in Docker** | Root `postinstall` is conditional; frontend-only images copy `scripts/postinstall.cjs`. Rebuild with current `Dockerfile`s from the repo root. |
| **Empty events / no demo data** | Run seed: Docker: `docker compose exec backend npm run db:seed`. Local: `npm run db:seed`. |
| **Database connection refused (local)** | Ensure Postgres is up (`docker compose up -d db` or your instance) and `DATABASE_URL` in `backend/.env` matches host, port, user, password, and database name. |
| **Integration tests skipped** | `order.integration.test.ts` needs `DATABASE_URL` in the environment. Export it in the shell or use the same `backend/.env` pattern as CI. |

---

## Currency

Each `Event` stores `currency` (**ISO 4217**, default **`INR`**). Integer amount fields (`basePricePaise`, `totalPaise`, `refundPaise`, etc.) are **minor currency units** — for INR, **paise** (100 = ₹1). `GET /api/events` and nested `order.event` on order responses include `currency` so clients know how to interpret amounts.

## Dynamic pricing model

For each `TicketTier` we store `basePricePaise`, `capacity`, and two threshold bands (`threshold1Pct` / `bump1Pct`, `threshold2Pct` / `bump2Pct`).

**Committed inventory** for pricing:

\[
\text{pct} = \frac{\text{sold} + \text{reserved}}{\text{capacity}} \times 100
\]

- **Sold**: `OrderTicket` rows with `status = active` on `Order.status = paid`.
- **Reserved**: `OrderTicket` rows with `status = reserved` on unpaid orders that are still within the 10‑minute hold (`Order.status = pending_payment` and `expiresAt > now()`).

**Current unit price** (see `backend/src/lib/pricing.ts`):

1. Start from `basePricePaise`.
2. If `pct > threshold2Pct`, multiply by `(1 + bump2Pct/100)`.
3. If `pct > threshold1Pct`, multiply by `(1 + bump1Pct/100)`.

Thresholds are evaluated in that order so both bumps can apply when stock is very low.

**Reserved-but-unpaid tickets count toward the % sold** for pricing. That matches “scarcity includes holds”: the next shopper sees a higher price when inventory is tied up in other checkouts, not only after payment.

**Price locking**: when `POST /api/orders` runs, each `OrderTicket` row stores `unitPriceLockedPaise` computed **before** inserting this order’s reservations. Later inventory changes do not change that row. If the user never pays, the order expires and reservations stop counting toward pricing.

**Selection vs checkout (important):** While the user is only choosing quantities on the checkout screen, the UI may show **live** prices from `GET /api/events/:id` (polling). Those numbers can move if inventory shifts. The **lock** is applied only when they click **Start checkout** — i.e. when `POST /api/orders` succeeds — not at the first moment they viewed a tier’s price. After the hold exists, locked amounts on existing ticket rows do not follow further live price changes.

**Race / concurrency**: order creation runs in a single DB transaction: re-check availability from counts, then insert reservations. If two buyers race for the last seats, the second transaction fails with “Not enough seats”.

**Postgres ID types**: UUID primary keys and foreign keys use native PostgreSQL `UUID` (`@db.Uuid` in Prisma). Storing UUIDs in `TEXT` columns caused `operator does not exist: text = uuid` because the driver binds parameters as `uuid` for `@default(uuid())` fields. The migration `20260331150000_native_uuid` converts existing `TEXT` id columns to `UUID`. `Order.user_id` stays `TEXT` (e.g. `demo-user`).

## Group order schema

- **`Order`**: one payment intent (`pending_payment` → `paid` / `expired`), money totals, optional `PromoCode`, `expiresAt` for the hold.
- **`OrderTicket`**: **one row per seat** (not only per line item). Fields:
  - `unitPriceLockedPaise` — pre-discount locked unit.
  - `allocatedDiscountPaise`, `netLinePaise`, `gstSharePaise` — snapshot after promo allocation and GST split.
  - `attendeeName`, `attendeeEmail` — per ticket.
  - `status`: `reserved` → `active` on successful payment, or `cancelled` on expiry or partial refund path.

This models “one payment, many attendees” and allows **independent cancellation** per ticket.

**Mixed tiers in one checkout:** `POST /api/orders` accepts multiple `{ tierId, quantity }` lines (e.g. 2× General + 2× VIP). Each seat is still one `OrderTicket` row with its own locked unit and attendee fields. Partial refund on cancel uses **that row’s** stored `netLinePaise` / `gstSharePaise`, not the tier’s current list price.

## Refund calculation

On `POST /api/orders/:id/tickets/:ticketId/cancel` (paid orders only, before `Event.cancellationCutoffAt` if set):

1. **Fees** (host config on `Event`): flat `cancellationFeeFlatPaise` plus `cancellationFeePercent` applied to the ticket’s **pre-GST net** (`netLinePaise`).
2. **Refundable net** = `max(0, netLinePaise - fee)`.
3. **GST refund** = proportional share of the original `gstSharePaise`:

   \[
   \text{gstRefund} = \text{round}\left(\text{gstSharePaise} \times \frac{\text{refundableNet}}{\text{netLinePaise}}\right)
   \]

4. **Total refund** = `refundableNet + gstRefund`.

So GST is refunded in proportion to the net amount returned, not double-counted.

## Promo codes

`PromoCode` supports percentage or flat discounts, optional `maxUses`, `minOrderAmountPaise`, date window, and optional `PromoCodeTier` rows (restrict to specific tiers). Usage increments on **successful payment**.

**One promo per order:** `Order` has a single optional `promoCodeId`. Applying a new code replaces the previous one. **Tier restrictions** (`PromoCodeTier`) mean: “this **one** discount applies only to ticket lines whose `tierId` is linked” (or no rows = all tiers). Eligible subtotal and discount are computed from those lines only.

**Not supported:** Stacking **two different codes** on the same order (e.g. a General-only code plus a VIP-only code in one checkout). To approximate “different treatment per tier” you would use **one** promo whose rules apply to a **union** of tiers (same % or flat on combined eligible subtotal), or change the product to allow multiple promos per order (schema + allocation rules).

**Preview**: `POST /api/orders/promo-preview` with `{ eventId, code, lines }` validates without an order. Successful responses include `lineDetails`: one row per seat with `tierName`, `unitPriceLockedPaise`, `eligible`, and `reason` (`included` or `tier_excluded_by_promo`). Error responses may also include `lineDetails` so the UI can explain exclusions. If a promo has tier restrictions but **no** basket line matches, the API returns an error (not a zero discount).

## Tests

- **From the repo root:** `npm test` runs **backend** then **frontend** Vitest suites.
- **Backend** (`backend/`): unit tests always run. **`order.integration.test.ts`** runs when `DATABASE_URL` is set (e.g. local Postgres or CI). It covers order expiry, reserved holds vs dynamic price, tier-only promos, minimum order (preview + `applyPromo`), cancellation cutoff, promo `maxUses` after pay, concurrency (last seats), payment retry, simulated payment delay (`PAYMENT_SIM_DELAY_MS`), and partial cancel/refunds. **`expire.test.ts`** mocks Prisma for `expireStaleOrders` without a DB.
- **Frontend** (`frontend/`): Vitest + Testing Library — e.g. `lib/format.test.ts`, `lib/checkoutDraft.test.ts`, `app/orders/[id]/order-detail.test.tsx`.
- **CI:** [`.github/workflows/ci.yml`](.github/workflows/ci.yml) starts Postgres, runs `prisma migrate deploy`, then `npm test`.

**Integration tests locally:** Start Postgres (e.g. `docker compose up -d db`), set `DATABASE_URL` to match `backend/.env.example`, run `cd backend && npm run db:migrate` once, then run `npm test` from the repo root with `DATABASE_URL` in the environment (e.g. `export DATABASE_URL=...` in the same shell, or use CI). If `DATABASE_URL` is unset, `order.integration.test.ts` is skipped.

## API highlights

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/api/events` | List events + tiers |
| GET | `/api/events/:id` | Event + live tier pricing snapshot |
| POST | `/api/orders` | Create order + reservations + locked prices |
| POST | `/api/orders/promo-preview` | Validate promo for a basket |
| POST | `/api/orders/:id/promo` | Apply promo to pending order |
| PATCH | `/api/orders/:id/attendees` | Per-ticket attendee fields |
| POST | `/api/orders/:id/pay` | Simulated payment |
| GET | `/api/orders/:id?userId=` | Order detail |
| POST | `/api/orders/:id/tickets/:ticketId/cancel?userId=` | Partial cancel + refund |

## Demo scope (hosts & events)

There is **no** authenticated “host” UI or `POST /api/events` to create events. **`Host` / `Event` / `TicketTier`** rows (including dynamic-pricing thresholds and bumps) are **inserted by `prisma/seed.ts`**. The runtime behavior (checkout, promos, refunds, concurrency) exercises the take-home requirements against that seeded data.

## Seed data

Three events at different inventory levels (see `backend/prisma/seed.ts`):

1. General tier ~69% sold — still **below** first threshold.
2. General tier ~75% sold — **first bump** active.
3. VIP tier ~92% sold — **second bump** active.

Promos: `VIP10` (VIP tier on event #2 only), `SAVE500`, `EARLY15`.

## License

MIT (demo / interview use).
