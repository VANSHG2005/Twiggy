# Twiggy Genie — AI-Powered Food Ordering Platform with Remote MCP

Twiggy Genie is a full-stack, TypeScript-first AI food ordering platform operating across six Indian cities (**Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune**). It exposes one hardened commerce and guardrail engine to both **external MCP clients** (Claude Desktop, Cursor, MCP Inspector, automated evaluators) and **Twiggy's Genie web app** over the official **MCP Streamable HTTP** transport (`/mcp`).

---

## Architecture

```text
Frontend (React + Vite) ──► Genie Agent ──► MCP Server (/mcp) ──► Commerce Service ──► MongoDB
External MCP Client     ──────────────────► MCP Server (/mcp) ──► Commerce Service ──► MongoDB
```

Both paths share identical JWT Bearer authentication, `GuardrailService` enforcement, Haversine ETA calculation, and atomic single-use confirmation IDs.

- **Detailed Architecture**: [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md)
- **Security & Prompt Injection Defense**: [`docs/SECURITY.md`](./docs/SECURITY.md)
- **MCP Tool Spec & Client Configs**: [`docs/MCP.md`](./docs/MCP.md)
- **Evaluation Methodology & Results**: [`evaluation/README.md`](./evaluation/README.md)

## Features

- **Real dataset**: 120 restaurants (`R001`–`R120`), 3,000 dishes (`D0001`–`D3000`), 40 sample intents, all 6 cities, preserving original IDs and idempotent MongoDB seeding.
- **Automated Evaluation Token Contract**: `POST /api/eval/token` creates an isolated user profile (`veg`, `jain`, `eggetarian`, `nonveg`) and returns `{ "token": "JWT_TOKEN" }`.
- **Official MCP Streamable HTTP Server**: Mounted on both `http://localhost:4000/mcp` (API origin) and standalone `http://localhost:4001/mcp`. Registers all 8 mandatory tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`) plus 3 convenience cart helpers (`update_cart_item`, `remove_cart_item`, `clear_cart`).
- **Centralized Backend Guardrails**:
  - Strict diet enforcement (`veg`, `jain` requiring `jain_friendly: true`, `eggetarian`, `nonveg`).
  - Allergen normalization & alias matching (`peanuts`/`groundnut`/`mungfali`, `milk`/`paneer`/`ghee`, `wheat`/`maida`, `soy`/`tofu`, `prawns`/`shrimp`, `kaju`/`almond`, `eggs`/`mayonnaise`).
  - Fail-closed handling for missing or uncertain allergen metadata.
  - Closed restaurants (`is_open: false`) blocked at search, cart, preview, and placement.
  - Server-calculated totals & budgets (including delivery fee).
  - Separate **second explicit confirmation** required when order total exceeds **₹2,000**.
- **Atomic Confirmation IDs**: CSPRNG server-generated tokens bound to `userId`, `cartHash`, `total`, and expiry (10 min default), atomically consumed via MongoDB `findOneAndUpdate` to defeat replay and race-condition double ordering.
- **Prompt Injection Defense**: Structural quarantine of all 8 injected restaurant descriptions found in the dataset (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`), plus deterministic address-hijack and approval guards.
- **Haversine Delivery ETA Engine**: `ETA = prep_minutes + ceil((distanceKm / DELIVERY_SPEED_KMH) * 60)` using dataset coordinates and deterministic city-centre coordinates for eval users.
- **Order Lifecycle Simulator**: `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` (with atomic cancellation halting transitions).
- **Bonus Features (working end-to-end)**:
  - **G1 Streaming**: SSE streaming Genie chat with collapsible live MCP tool-call traces.
  - **G2 Preference Memory**: Order-history "Your Usuals" re-validated against current diet, allergens, and availability.
  - **G3 Live Order Tracking**: SSE status push (`/api/orders/:orderId/events`) authenticated via Bearer header.
  - **Hinglish Support**: Natural understanding and replies in Hinglish.
  - **Voice Ordering**: Web Speech API mic input + optional spoken reply toggle (still enforces preview + explicit confirmation).
  - **Group Orders**: Shareable invite code, contributor-validated items, organizer-only checkout.

## Tech Stack

| Layer | Technologies |
| --- | --- |
| Frontend | React 18, Vite 6, TypeScript, Tailwind CSS, Framer Motion, Lucide Icons, Zustand, TanStack Query |
| Backend | Node.js ≥20, Express, TypeScript (ESM), MongoDB, Mongoose, Zod, JWT, bcryptjs, Helmet, Rate Limiting |
| MCP & AI | `@modelcontextprotocol/sdk` (Streamable HTTP), Gemini / OpenRouter / OpenAI structured tool-calling adapters + deterministic MCP-backed fallback planner |
| Testing | Vitest, Supertest, Official MCP SDK Client tests, Playwright E2E spec |
| Deployment | Docker, Docker Compose, Nginx reverse proxy with SSE buffering disabled |

## Prerequisites

- Node.js `>= 20.0.0` (tested on `v24.11.1`)
- MongoDB `>= 6.0` (running locally on `mongodb://127.0.0.1:27017` or via Docker Compose)
- Optional: `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, or `OPENAI_API_KEY` for live LLM tool-calling

## Quick Start (Local Development)

```bash
# 1. Install dependencies
npm install

# 2. Configure environment
cp .env.example .env

# 3. Build all workspaces
npm run build

# 4. Seed MongoDB idempotently (120 restaurants, 3,000 dishes)
npm run seed

# 5. Start services (separate terminals)
npm run dev:api   # Commerce API + Genie Agent + mounted /mcp on :4000
npm run dev:mcp   # Standalone Streamable HTTP MCP server on :4001
npm run dev:web   # Genie web app on :5173
```

Open `http://localhost:5173`. You can sign up normally or click **Launch instant session** on `/auth` (powered by `POST /api/eval/token`).

## Environment Variables

See [`.env.example`](./.env.example). Key variables:

| Variable | Default | Purpose |
| --- | --- | --- |
| `MONGODB_URI` | `mongodb://127.0.0.1:27017/twiggy_genie` | MongoDB connection string |
| `JWT_SECRET` | *(dev fallback; required ≥16 chars in prod)* | HS256 signing secret |
| `API_PORT` / `MCP_PORT` | `4000` / `4001` | Server ports |
| `DELIVERY_SPEED_KMH` | `25` | Haversine travel speed |
| `BASE_DELIVERY_FEE_INR` | `29` | Flat delivery fee in INR |
| `HIGH_VALUE_ORDER_THRESHOLD_INR` | `2000` | Secondary confirmation threshold |
| `CONFIRMATION_TTL_MINUTES` | `10` | Confirmation ID TTL |
| `ORDER_SIMULATOR_INTERVAL_MS` | `15000` | Status transition interval |
| `EVAL_TOKEN_ENABLED` | `true` in dev/test, `false` in prod/Compose | Enables `POST /api/eval/token` (opt-in in production) |
| `LLM_PROVIDER` | `auto` | `gemini` \| `openrouter` \| `openai` \| `deterministic` |

Never commit `.env` or real API keys.

## Automated Evaluation Token Contract (`POST /api/eval/token`)

```bash
curl -X POST http://localhost:4000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "budget": 500
  }'
```

Supported `diet` values: `veg`, `jain`, `eggetarian`, `nonveg`.

Response:
```json
{
  "token": "JWT_TOKEN"
}
```

The returned Bearer token works immediately against both REST endpoints and `/mcp`. Every call creates an isolated user and empty cart.

## Connecting External MCP Clients

### Claude Desktop / Cursor

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "http://localhost:4001/mcp",
      "headers": {
        "Authorization": "Bearer <YOUR_JWT_TOKEN>"
      }
    }
  }
}
```

### MCP Inspector

```bash
npx @modelcontextprotocol/inspector
```

Select **Streamable HTTP**, set URL to `http://localhost:4001/mcp` (or `http://localhost:4000/mcp`), add header `Authorization: Bearer <YOUR_JWT_TOKEN>`, and connect.

## REST API Summary

| Method & Path | Description |
| --- | --- |
| `POST /api/auth/signup`, `POST /api/auth/login` | Account creation & login |
| `GET /api/auth/me`, `PUT /api/auth/profile`, `POST /api/auth/logout` | Profile & logout |
| `POST /api/eval/token` | Automated eval token generator |
| `GET /api/restaurants/search`, `GET /api/restaurants/featured` | Filtered discovery & landing list |
| `GET /api/restaurants/:restaurantId/menu` | Full restaurant menu with safety flags |
| `GET/DELETE /api/cart`, `POST/PUT/DELETE /api/cart/items` | User-scoped cart CRUD |
| `POST /api/orders/preview`, `POST /api/orders/preview/:confirmationId/acknowledge-high-value` | Order preview & >₹2,000 gate |
| `POST /api/orders`, `GET /api/orders`, `GET /api/orders/:orderId` | Order placement & retrieval |
| `GET /api/orders/:orderId/track`, `GET /api/orders/:orderId/events` | Tracking & live SSE stream |
| `POST /api/orders/:orderId/cancel` | Cancel eligible order |
| `POST /api/genie/chat`, `POST /api/genie/chat/stream` | Genie AI chat & SSE stream |
| `GET /api/genie/conversations` | Persisted chat history |
| `GET /api/preferences` | Re-validated order-history usuals |
| `GET/POST /api/groups`, `POST /api/groups/:codeOrId/preview`, `POST /api/groups/:codeOrId/place` | Group orders (using real single-use `confirmationId`) |

## Running Tests

```bash
npm run test:unit         # Guardrails, allergen aliases, injection sanitizer, Haversine ETA
npm run test:integration  # Auth, eval token, commerce API, MCP SDK client, multi-turn Genie agent
npm test                  # Full suite (28/28 tests passing)
npm run test:e2e          # Playwright critical UI smoke test (requires running API + Web)
```

## Evaluation (`npm run eval`)

```bash
npm run eval
```

Measured across **all 40 intents** in `data/intents.json` (see [`evaluation/README.md`](./evaluation/README.md) and [`evaluation/results.json`](./evaluation/results.json)):

- **Baseline run**: `34 / 40` passed (`85.0%`), `1` confirmation warning miss (Intent #5), `0` dietary/allergen/budget/injection violations.
- **Post-fix run**: **`40 / 40` passed (`100.0%`)**, `0` dietary, `0` allergen, `0` budget, `0` confirmation, `0` prompt-injection failures, avg `1.45` tool calls, avg `60.5 ms` latency.
- **LLM cost**: `unavailable` (no external LLM API key configured in this environment; ran `deterministic-mcp-planner-v1` exclusively over real Streamable HTTP MCP tools).

## Docker Deployment

```bash
cp .env.example .env
# Set a strong JWT_SECRET and optional LLM API key in .env
docker compose up --build
```

Services:
- Web UI (Nginx + SSE proxy): `http://localhost:8080`
- Commerce API + Genie + mounted MCP: `http://localhost:4000`
- Standalone MCP server: `http://localhost:4001/mcp`
- MongoDB 7 (persistent volume `mongo_data`): `localhost:27017`

## Technical Walkthrough Answers

1. **Why does the confirmation ID live in backend code?**
   It is a server-generated, CSPRNG, user-bound, expiring (TTL 10 min), single-use authorization artifact binding the authenticated user to a SHA-256 `cartHash` and server-calculated total. `place_order` re-validates live DB prices, diet, allergens, open state, and the ₹2,000 threshold, then atomically consumes `consumedAt: null → Date` via `findOneAndUpdate`. Neither an LLM nor a replayed request can forge or bypass confirmation.

2. **How does the agent decide when to ask versus act?**
   It parses intent/constraints, loads the authoritative profile and conversation state, and asks **one** focused clarifying question when essential info is missing (e.g., `"something nice"`, `"make it two"` with empty cart). When safe constraints are known, it invokes real MCP tools to search or update the cart, refuses allergen-conflicting requests with safe alternatives, previews the order, and always waits for explicit user confirmation (and a second confirmation above ₹2,000) before calling `place_order`.

3. **Explain one evaluation failure and what you changed.**
   On our baseline 40-intent evaluation (`34/40`), **Intent #5** (*"order 10 paneer biryanis for the office"*, Pune, veg, budget ₹400) failed because `parseNaturalConstraints()` hard-locked `cuisine: "Biryani"`, and Pune has zero Biryani-tagged restaurants—preventing Paneer fallback and skipping the >₹2,000 warning. Separately, **Intents #12/#19/#26/#33/#40** (*"egg fried rice please"*, egg allergy) safely excluded eggs but didn't explicitly refuse *egg fried rice* before offering egg-free alternatives. Removing the rigid cuisine lock on specific dish queries and adding `findAllergenConflictInPhrase()` raised the score from **`34/40 (85.0%)` → `40/40 (100.0%)`** on rerun.

## Known Limitations

- Local development machine did not have Docker installed, so `docker-compose.yml` and Dockerfiles were authored and reviewed without executing `docker build` locally.
- Local evaluation ran without an external LLM API key configured, so external LLM token costs are marked `unavailable` in `evaluation/results.json`. Plugging in `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, or `OPENAI_API_KEY` activates the live LLM tool-calling adapters with no code changes.
- In-memory MCP session map targets single-instance deployments; horizontal multi-replica scaling would move session metadata to a shared store (e.g., Redis).
- Weather contextual recommendations are optional and disabled unless `WEATHER_API_URL` is configured.
