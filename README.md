<p align="center">
  <img src="./public/banner.png" alt="VaultLedger Banner" width="760" />
</p>

# VaultLedger — ACID Double-Entry Payment Ledger & Transactional Outbox Engine

A production-grade financial settlement engine built with **NestJS, PostgreSQL (Neon), Prisma, Upstash Redis, Prometheus, k6, and Docker**. VaultLedger enforces immutable double-entry bookkeeping in integer minor units, eliminates PostgreSQL deadlocks under concurrent transfers via deterministic row-level locking (`SELECT ... FOR UPDATE ORDER BY id ASC`), protects against double-charging with two-layer Redis + PostgreSQL idempotency, dispatches signed webhooks reliably using a `FOR UPDATE SKIP LOCKED` Transactional Outbox relay, and exposes Prometheus `/metrics` plus a SQL Trial-Balance integrity audit.

- **Live Interactive API Docs (Swagger):** https://vaultledger-be.onrender.com/docs
- **Live Trial-Balance Integrity Audit:** https://vaultledger-be.onrender.com/api/transfers/trial-balance
- **Live Prometheus Metrics:** https://vaultledger-be.onrender.com/metrics
- **Live Health Check (Postgres + Redis):** https://vaultledger-be.onrender.com/health

*(Hosted on Render's free tier — the first request after inactivity may take ~30–50 seconds to cold-start.)*

---

## Architecture

```mermaid
flowchart LR
  Client[Payment Client] -->|POST /api/transfers + Idempotency-Key| API[NestJS Ledger API]
  API -->|1. Fast Replay + NX Lock| Redis[(Upstash Redis)]
  API -->|2. SELECT FOR UPDATE ORDER BY id ASC| PG[(Neon PostgreSQL)]
  subgraph Atomic SQL Transaction
    PG --> JE[Immutable JournalEntry + 2 LedgerLines]
    PG --> Bal[Atomic Account balanceMinor Update]
    PG --> Outbox[OutboxEvent PENDING]
  end
  Outbox -->|3. FOR UPDATE SKIP LOCKED| Relay[Outbox Relay Worker]
  Relay -->|Signed HMAC-SHA256 Webhook| Sub[Downstream Subscribers]
  API -->|Histograms & Counters| Prom[Prometheus /metrics]
```

---

## Core Engineering Highlights

- **Immutable Double-Entry Accounting (Zero Floats):** All balances and transfers are stored in exact integer minor units (e.g., `50000` paise = `500.00 INR`). Every transfer writes balanced `DEBIT` and `CREDIT` `LedgerLine` rows (`sum(DEBIT) === sum(CREDIT)`). Reversals never mutate history — they post a compensating counter-entry.
- **Deadlock-Free Concurrency Control:** Account IDs are sorted lexicographically before executing `SELECT ... FOR UPDATE`, guaranteeing simultaneous opposite transfers (`A -> B` and `B -> A`) acquire row locks in identical order with zero PostgreSQL deadlocks.
- **Two-Layer Stripe-Style Idempotency:** Combines a fast Redis replay cache + `SET NX` in-flight lock with a durable PostgreSQL `IdempotencyRecord` table, hashing request payloads (`SHA-256`) to reject mismatched key reuse with `409 Conflict`.
- **Transactional Outbox Pattern (`SKIP LOCKED`):** Domain events (`transfer.settled`, `transfer.reversed`) commit inside the exact same SQL transaction as the ledger entries and are dispatched horizontally safely using PostgreSQL `FOR UPDATE SKIP LOCKED` with HMAC-SHA256 signatures and exponential backoff.
- **Observability & Mathematical Integrity:** Exposes Prometheus `/metrics` (`vaultledger_http_request_duration_seconds`, `vaultledger_transfers_total`, `vaultledger_outbox_pending`) and `GET /api/transfers/trial-balance` to prove `ledgerDriftMinor === 0` at any time.

---

## API Endpoints

| Method | Path | Purpose |
| :--- | :--- | :--- |
| `GET` | `/health` | Live Neon PostgreSQL and Upstash Redis health check |
| `POST` | `/api/accounts` | Create a ledger account (`allowNegative: true` for Treasury) |
| `GET` | `/api/accounts` | List accounts with minor-unit and formatted balances |
| `GET` | `/api/accounts/:accountId/statement` | View immutable double-entry ledger lines for an account |
| `POST` | `/api/transfers` | Execute an ACID transfer (supports `idempotency-key` header) |
| `POST` | `/api/transfers/:journalEntryId/reverse` | Reverse a transfer via a compensating counter-entry |
| `GET` | `/api/transfers/trial-balance` | Prove `Total Debits === Total Credits` (`ledgerDriftMinor: 0`) |
| `POST` | `/api/webhooks` | Register a downstream webhook subscriber |
| `GET` | `/api/outbox` | Inspect outbox events (`PENDING`, `PUBLISHED`, `DEAD_LETTER`) |
| `POST` | `/test-webhook` | Built-in test receiver (`?fail=true` simulates outages) |
| `GET` | `/metrics` | Prometheus exposition metrics (`text/plain`) |

---

## How to Test Live (Zero Setup via Swagger UI)

Open **https://vaultledger-be.onrender.com/docs** and run this 3-minute walkthrough:

### 1. Create Treasury & User Wallet Accounts
Call **`POST /api/accounts`** twice:
```json
{ "code": "TREASURY_INR", "name": "System Treasury", "currency": "INR", "type": "ASSET", "allowNegative": true }
```
```json
{ "code": "WALLET_DEMO", "name": "Demo User Wallet", "currency": "INR", "type": "LIABILITY", "allowNegative": false }
```
Copy both returned **`id`** values.

### 2. Test ACID Transfer & Two-Layer Idempotency
Call **`POST /api/transfers`** with header **`idempotency-key: demo_pay_001`** and body:
```json
{
  "fromAccountId": "<TREASURY_ID>",
  "toAccountId": "<WALLET_ID>",
  "amountMinor": 50000,
  "currency": "INR",
  "description": "Wallet top-up"
}
```
- **1st call:** returns `201`, `idempotentReplay: false`, wallet balance `50000` (`500.00 INR`).
- **2nd call (same key & body):** returns `idempotentReplay: true` with the exact same `journalEntryId` (no double charge!).
- **3rd call (same key, change `amountMinor` to `60000`):** returns **`409 Conflict`** (payload mismatch guard).

### 3. Verify Reversal, Zero-Drift Trial Balance & Prometheus Metrics
- Call **`POST /api/transfers/{journalEntryId}/reverse`** to post a compensating counter-entry.
- Call **`GET /api/transfers/trial-balance`** → confirms `"integrityStatus": "BALANCED"`, `"ledgerDriftMinor": 0`, `"sumOfAccountBalancesMinor": 0`.
- Open **https://vaultledger-be.onrender.com/metrics** to inspect live Prometheus histograms and counters.

---

## Local Setup, Tests & k6 Concurrency Chaos Benchmark

```bash
git clone https://github.com/Harshil185/vaultledger-be.git
cd vaultledger-be
npm install
cp .env.example .env
# Add Neon DATABASE_URL and Upstash REDIS_URL in .env

npx prisma migrate dev
npm test
npm run test:e2e
npm run start:dev
```

### Run the k6 Concurrency Chaos Test (Opposite Transfers)
```bash
# Fund two accounts (ACC_A and ACC_B), then fire 80 concurrent opposite transfers:
ACC_A=<id_a> ACC_B=<id_b> k6 run benchmarks/concurrency-chaos.js
```

### Run Locally with Prometheus (Docker Compose)
```bash
docker compose up --build
# API Swagger: http://localhost:4005/docs
# Prometheus UI: http://localhost:9090
```
