# Hotel Rate Comparator (Temporal Workflows)

Full-stack hotel rate comparison app built with **React + TypeScript + Vite**, **Express + TypeScript**, and **Temporal** (`@temporalio/*` TypeScript SDK).

Each search starts a Temporal workflow that calls two mock hotel suppliers (`SupplierA` and `SupplierB`) in parallel, applies per-supplier retry and timeout budgets, cancels slow or abandoned supplier HTTP calls, and deterministically picks the cheapest hotel rate.

---

## Prerequisites

- **Node.js** 22 or 24 LTS (see [.nvmrc](.nvmrc)).
- **Temporal CLI** (`temporal` command in your `PATH`):
  - **macOS (Homebrew):** `brew install temporal`
  - **Windows (Scoop / WinGet / direct binary):**
    - `winget install Temporal.TemporalCLI` (or download the Windows archive from the [Temporal CLI releases](https://github.com/temporalio/cli/releases) and place `temporal.exe` in your `PATH`).
  - **Linux:**
    - `curl -sSf https://temporal.download/cli.sh | sh`

Verify both tools:

```bash
node -v
temporal --version
```

---

## Setup

```bash
npm install
cp .env.example .env   # optional; defaults already match local ports
```

(On Windows PowerShell: `Copy-Item .env.example .env`.)

---

## Run Commands (in order)

1. **Terminal 1 — Start local Temporal server** (gRPC on `127.0.0.1:7233`, Web UI on `http://localhost:8233`):
   ```bash
   npm run temporal
   ```
2. **Terminal 2 — Start API, Temporal Worker, and Frontend together**:
   ```bash
   npm run dev
   ```
   Or run each service separately in its own terminal:
   ```bash
   npm run dev:api      # Express API + mock suppliers on http://localhost:4000
   npm run dev:worker   # Temporal worker polling task queue "hotel-search-queue"
   npm run dev:web      # Vite React app on http://localhost:5173
   ```

Open the app at `http://localhost:5173` and the Temporal UI at `http://localhost:8233`.

---

## Environment Variables

See [.env.example](.env.example).

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `4000` | Express API and mock supplier port |
| `TEMPORAL_ADDRESS` | `127.0.0.1:7233` | Temporal gRPC server address |
| `TEMPORAL_NAMESPACE` | `default` | Temporal namespace |
| `TASK_QUEUE` | `hotel-search-queue` | Temporal task queue shared by API and worker |
| `FRONTEND_ORIGIN` | `http://localhost:5173` | Allowed CORS origin |
| `SUPPLIER_BASE_URL` | `http://127.0.0.1:4000` | Base URL called by the activity |
| `ENABLE_SCENARIOS` | `true` | Set to `false` to ignore request `scenario` overrides |
| `VITE_API_URL` | `http://localhost:4000` | Direct backend URL used by the React app (no Vite proxy) |

---

## Architecture

```mermaid
flowchart LR
  UI["React Frontend (5173)"] -->|"POST /api/search-hotels\n(AbortController)"| API["Express API (4000)"]
  API -->|"Start / Result / Cancel"| Temporal["Temporal Server (7233)\nUI: 8233"]
  Temporal <-->|"Poll task queue"| Worker["Temporal Worker"]
  Worker -->|"Parallel activities\n+ heartbeats + abort signal"| MockA["GET /supplierA/hotels (4000)"]
  Worker -->|"Parallel activities\n+ heartbeats + abort signal"| MockB["GET /supplierB/hotels (4000)"]
```

---

## API Examples (`curl`)

Default search (`SupplierB` wins at ₹4,200):

```bash
curl -X POST http://localhost:4000/api/search-hotels \
  -H "Content-Type: application/json" \
  -d '{
    "requestId": "11111111-1111-4111-8111-111111111111",
    "city": "Delhi",
    "checkIn": "2027-01-10",
    "checkOut": "2027-01-12"
  }'
```

Supplier A fails twice then succeeds (`flaky`), Supplier B returns `500` (`error`):

```bash
curl -X POST http://localhost:4000/api/search-hotels \
  -H "Content-Type: application/json" \
  -d '{
    "requestId": "22222222-2222-4222-8222-222222222222",
    "city": "Mumbai",
    "checkIn": "2027-01-10",
    "checkOut": "2027-01-12",
    "scenario": { "supplierA": "flaky", "supplierB": "error" }
  }'
```

Supplier A hangs (`slow`), Supplier B succeeds immediately (watch `[SupplierA] request aborted by caller` in the API log after ~5 s):

```bash
curl -X POST http://localhost:4000/api/search-hotels \
  -H "Content-Type: application/json" \
  -d '{
    "requestId": "33333333-3333-4333-8333-333333333333",
    "city": "Goa",
    "checkIn": "2027-01-10",
    "checkOut": "2027-01-12",
    "scenario": { "supplierA": "slow", "supplierB": "ok" }
  }'
```

---

## Demo Scenarios from the UI

Open **Demo controls** on the search form and pick the supplier modes below:

| Scenario | City | Supplier A | Supplier B | Expected Result |
|---|---|---|---|---|
| Default (B cheaper) | Delhi | `ok` | `ok` | Supplier B (₹4,200) |
| A cheaper | Delhi | `discount` | `ok` | Supplier A (₹3,500) |
| Tie (deterministic) | Delhi | `tie` | `tie` | Supplier A (₹4,000) |
| B delayed but succeeds | Delhi | `ok` | `delay` | Supplier B after ~2 s |
| A fails, B succeeds | Delhi | `error` | `ok` | Supplier B + partial note |
| Both fail | Delhi | `error` | `error` | HTTP 502 error card |
| One empty | Delhi | `empty` | `ok` | Supplier B (₹4,200) |
| Both empty / unknown city | Pune | `ok` | `ok` | "No hotels found" |
| A slow (>5 s budget) | Delhi | `slow` | `ok` | Supplier A aborted at 5 s; Supplier B returned + note |
| A hangs (timeout) | Delhi | `timeout` | `ok` | Supplier A aborted at 5 s; Supplier B returned + note |
| A flaky (fails 2x then ok) | Delhi | `flaky` | `error` | Supplier A succeeds on attempt 3 |
| A malformed JSON shape | Delhi | `malformed` | `ok` | Retried, then marked failed; Supplier B returned + note |
| A bad request (400) | Delhi | `badrequest` | `ok` | Not retried; Supplier B returned + note |
| User cancels mid-way | Delhi | `timeout` | `timeout` | Click **Cancel search**; workflow shows **Cancelled** in Temporal UI |

---

## Scripts

| Command | Description |
|---|---|
| `npm run temporal` | Start local Temporal dev server (`temporal server start-dev`) |
| `npm run dev` | Run API, worker, and web app together with `concurrently` |
| `npm run dev:api` | Run Express API + mock suppliers (`tsx watch`) |
| `npm run dev:worker` | Run Temporal worker (`tsx watch`) |
| `npm run dev:web` | Run Vite React frontend |
| `npm run typecheck` | Type-check backend and frontend |
| `npm run build` | Compile backend TypeScript and build frontend bundle |
| `npm test` | Run backend Jest tests and frontend Vitest tests |

---

## Test-to-Scenario Mapping

| Scenario | Test File | Test Name |
|---|---|---|
| Supplier A cheaper | `backend/test/workflows.test.ts` | `1. Supplier A cheaper -> returns A` |
| Supplier B cheaper | `backend/test/workflows.test.ts` | `2. Supplier B cheaper -> returns B` |
| Same rate (tie, B resolves first) | `backend/test/workflows.test.ts` | `3. Both return same rate -> A (also when B resolves first)` |
| A fails, B succeeds | `backend/test/workflows.test.ts` | `4. Supplier A fails, B succeeds -> B` |
| Both fail | `backend/test/workflows.test.ts` | `5. Both fail -> ALL_SUPPLIERS_FAILED` |
| One returns empty (both directions) | `backend/test/workflows.test.ts` | `6. One returns empty -> uses the other (both directions)` |
| Both return empty | `backend/test/workflows.test.ts` | `7. Both return empty -> "No hotels found"` |
| One takes >5 s (cancelled) | `backend/test/workflows.test.ts` | `8. One supplier takes >5s -> slow activity is cancelled, other result returned` |
| A fails 2x then succeeds on attempt 3 | `backend/test/workflows.test.ts` | `9. Supplier A fails 2x before success -> succeeds on attempt 3` |
| User cancels mid-way | `backend/test/workflows.test.ts` | `10. User cancels mid-way -> workflow ends Cancelled and both activities observe cancellation` |
| Empty + failed | `backend/test/workflows.test.ts` | `empty + failed returns no_hotels with failed supplier listed (both directions)` |
| Both time out | `backend/test/workflows.test.ts` | `both suppliers time out -> ALL_SUPPLIERS_FAILED and both observe cancellation` |
| Retries exhausted (3 failures) | `backend/test/workflows.test.ts` | `fails 3 times (retries exhausted) -> supplier marked failed` |
| Non-retryable 4xx attempted once | `backend/test/workflows.test.ts` | `non-retryable error is attempted once only` |
| Pure selection & immutability | `backend/test/selectCheapest.test.ts` | All tests |
| Input validation boundaries | `backend/test/validation.test.ts` | All tests |
| Activity errors, heartbeats, abort | `backend/test/activities.test.ts` | All tests |
| API status codes & disconnect cancel | `backend/test/api.test.ts` | All tests |
| Real workflow + activity + mock server | `backend/test/integration.test.ts` | `runs default, discount, flaky, and slow scenarios end-to-end` |
| Frontend form, states, cancel | `frontend/test/App.test.tsx` | All tests |

---

## Design Decisions

- **Single `fetchSupplierHotels` activity** parameterized by `supplier` so both suppliers share identical validation, heartbeat, and cancellation logic.
- **Cooperative cancellation everywhere:** `CancellationScope.withTimeout(5_000, ...)` cancels slow activities, `Context.current().cancellationSignal` aborts `fetch`, and `res.on('close')` cancels the Temporal workflow when the browser aborts.
- **Lazy Temporal client:** The Express API starts even if Temporal is offline, returns `503` on unavailability, resets the client on transport errors, and recovers automatically without a restart.
- **Typed error mapping:** HTTP status codes are derived from Temporal error classes (`WorkflowExecutionAlreadyStartedError`, `WorkflowFailedError`, `ApplicationFailure`, `TimeoutFailure`, gRPC `ServiceError`) rather than brittle message matching.
- **Direct browser-to-API calls** (no Vite dev proxy) so `AbortController.abort()` reaches Express directly.
- **Pure shared constants** (`backend/src/shared/constants.ts`) free of `process.env` so workflow bundles stay deterministic.
- **Pre-bundled workflow for Jest** (`backend/scripts/bundleWorkflow.js`) compiles and bundles the Temporal workflow once before Jest runs, avoiding Jest's VM-modules and `@swc/core` native binding conflicts.

---

## Assumptions

- Prices are per night in INR, integer values, and stay dates do not alter mock prices.
- The backend accepts `checkIn >= (UTC today - 1 day)` so travelers in timezones behind UTC are never rejected for booking "today".
- Cities are matched case-insensitively after trimming; supported mock cities are Delhi, Mumbai, Bangalore, and Goa (unknown cities return `[]`).
- `flaky` mode tracks attempt counts per `requestId + supplier` in memory.
- Within a single supplier, ties on price break by lexicographically lowest `hotelId`.
- If one supplier returns `[]` and the other fails, the result is `no_hotels` with the failed supplier included in `failedSuppliers` (because one supplier did answer successfully).

---

## Known Limitations

- Mock supplier APIs only — no live external hotel providers.
- The `flaky` retry counter lives in memory and resets when the API restarts.
- No authentication, authorization, or rate limiting.
- No database or search history persistence.
- Check-in/check-out dates are validated but do not affect mock prices or availability.
- Frontend maintains its own small `types.ts` instead of a third shared workspace package.
- Disconnect-based cancellation (`res.on('close')`) relies on the connection closing cleanly; a buffering reverse proxy may delay or swallow client disconnects.
