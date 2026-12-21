# Twiggy Genie — System Architecture

## Overview

Twiggy Genie is a TypeScript-first, AI-powered food ordering platform operating across six Indian cities (**Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune**). It exposes a single hardened commerce engine to two symmetric clients:

1. **External MCP clients** (Claude Desktop, Cursor, MCP Inspector, automated evaluators) over the official **MCP Streamable HTTP** transport (`/mcp`).
2. **Genie Web Application** whose AI agent orchestrates orders exclusively through the **same MCP Streamable HTTP tools**—never directly touching the database.

```mermaid
flowchart LR
  subgraph Clients
    WEB["Genie Web App\n(React + Vite + Tailwind)"]
    EXT["External MCP Clients\n(Claude Desktop / Cursor / Inspector)"]
  end

  subgraph Edge["API & MCP Layer"]
    API["Express Commerce API\n(apps/api :4000)"]
    MCP["MCP Streamable HTTP Server\n(/mcp on :4001 & mounted on :4000)"]
    AGENT["Genie Agent Orchestrator\n(apps/genie-agent)"]
  end

  subgraph Domain["Shared Domain Packages"]
    COM["@twiggy/commerce\n(Search, ETA, Cart, Orders, Simulator)"]
    GRD["@twiggy/guardrails\n(Diet, Allergens, Budget, Injection)"]
    DBP["@twiggy/database\n(Mongoose Models & Atomic Locks)"]
  end

  MONGO[("MongoDB\n120 Restaurants · 3,000 Dishes")]

  WEB -->|"REST + SSE"| API
  API --> AGENT
  AGENT -->|"Official MCP SDK Client\n(Bearer JWT)"| MCP
  EXT -->|"Streamable HTTP\n(Bearer JWT)"| MCP
  API --> COM
  MCP --> COM
  COM --> GRD
  COM --> DBP
  DBP --> MONGO
```

## Component Boundaries

| Package / App | Responsibility |
| --- | --- |
| `@twiggy/shared` | Core TypeScript types, city centers, allergen alias dictionary, error hierarchy, redacted logger, env config loader. |
| `@twiggy/schemas` | Zod schemas for REST endpoints, `/api/eval/token`, MCP tool inputs/outputs, and Genie requests. |
| `@twiggy/guardrails` | Centralized `GuardrailService` enforcing diet compatibility, normalized allergen safety (fail-closed on missing data), open-restaurant checks, budget limits, the ₹2,000 secondary confirmation rule, and untrusted text sanitization. |
| `@twiggy/database` | Mongoose connection management, schemas, compound indexes, and atomic confirmation consumption primitives. |
| `@twiggy/commerce` | Reusable domain services: `EtaService` (Haversine), `AuthService`, `CatalogService`, `CartService`, `OrderService`, `OrderLifecycleSimulator`, `PreferenceService`, and `GroupOrderService`. |
| `@twiggy/mcp` | Official `@modelcontextprotocol/sdk` Streamable HTTP server (`/mcp`) with per-request JWT Bearer authentication, session-owner binding, and 8 mandatory tools (+ 3 cart helper tools). |
| `@twiggy/genie-agent` | Multi-turn conversational orchestrator with multi-provider LLM adapter (Gemini / OpenRouter / OpenAI) and a deterministic MCP-backed fallback planner when no API key is configured. |
| `@twiggy/api` | Express REST API (`/api/auth`, `/api/eval/token`, `/api/restaurants`, `/api/cart`, `/api/orders`, `/api/genie`, `/api/groups`, `/api/preferences`) plus mounted `/mcp` endpoint and SSE tracking streams. |
| `@twiggy/web` | Responsive React + Vite + Tailwind CSS + Framer Motion UI featuring Landing, Auth, Genie AI chat with live tool traces, Restaurant Discovery, Live Cart, Order Preview/Confirmation, Order Tracking, Preferences, and Group Orders. |

## Request & Order Lifecycle

```mermaid
sequenceDiagram
  actor User
  participant Agent as Genie Agent / MCP Client
  participant MCP as MCP Server (/mcp)
  participant Com as Commerce Service
  participant Grd as GuardrailService
  participant DB as MongoDB

  User->>Agent: "Spicy veg under ₹300 in 30 min, no peanuts"
  Agent->>MCP: search_restaurants (Bearer JWT)
  MCP->>Com: CatalogService.search()
  Com->>Grd: Filter diet + allergens + open + ETA + budget
  Com->>DB: Query restaurants & dishes
  MCP-->>Agent: Eligible matches (descriptions quarantined)

  User->>Agent: "Add the first one"
  Agent->>MCP: add_to_cart(dishId, quantity)
  MCP->>Com: CartService.addItem()
  Com->>Grd: Re-validate open, diet, allergens, cross-restaurant
  Com->>DB: Persist user-scoped Cart

  User->>Agent: "Preview my order"
  Agent->>MCP: preview_order()
  MCP->>Com: OrderService.previewOrder()
  Com->>Grd: Validate cart, budget, ₹2,000 rule, ETA
  Com->>DB: Insert OrderConfirmation (single-use, TTL 10m, cartHash)
  MCP-->>Agent: confirmationId + breakdown

  User->>Agent: "Yes, place the order"
  Agent->>MCP: place_order(confirmationId)
  MCP->>Com: OrderService.placeOrder()
  Com->>DB: Re-load Cart & User, recompute cartHash & total
  Com->>Grd: Re-validate diet, allergens, open, budget, ₹2,000
  Com->>DB: Atomic findOneAndUpdate(consumedAt: null, expiresAt > now, cartHash)
  Com->>DB: Insert Order (status: PLACED)
  MCP-->>Agent: Confirmed OrderDTO
```

## Confirmation Artifact Design

`OrderConfirmation` binds:
- `confirmationId`: 128-bit cryptographically random token (`cf_<hex>`).
- `userId`: Owner extracted exclusively from the verified JWT.
- `cartSnapshot`: Exact line items, unit prices, and metadata at preview time.
- `cartHash`: SHA-256 digest of canonicalized restaurant ID, sorted items/quantities/prices, delivery address, user diet, and user allergen list.
- `total`: Server-calculated subtotal + delivery fee.
- `requiresHighValueConfirmation`: Boolean true whenever `total > 2000` (INR).
- `highValueAcknowledged`: Separate server-side boolean that must be explicitly acknowledged after preview before `place_order` succeeds for orders above ₹2,000.
- `expiresAt`: Expiring timestamp (default 10 minutes) backed by both explicit query checks and a MongoDB TTL index.
- `consumedAt`: Atomically flipped from `null` to `new Date()` via `findOneAndUpdate`, preventing concurrent double-ordering and replay attacks.

## Delivery ETA Engine

```
distanceKm     = Haversine(restaurant.lat, restaurant.lng, user.lat, user.lng)
travelMinutes  = ceil((distanceKm / DELIVERY_SPEED_KMH) * 60)
totalEtaMinutes = dish.prep_minutes + travelMinutes
```

- Uses exact dataset coordinates (`R001`–`R120`).
- Uses deterministic city-centre coordinates for `/api/eval/token` users and saved coordinates for registered users.
- Filters out restaurants whose `totalEtaMinutes > maxEtaMinutes` when an ETA constraint is supplied.

## Database Relationships

- `users` (1) → (0..1) `carts` (unique `userId` index)
- `users` (1) → (0..N) `orders` (indexed `{ userId: 1, createdAt: -1 }`)
- `users` (1) → (0..N) `order_confirmations` (unique `confirmationId`, TTL on `expiresAt`)
- `users` (1) → (0..N) `genie_conversations` (indexed `{ userId: 1, updatedAt: -1 }`)
- `restaurants` (1) → (25) `dishes` (dataset IDs preserved: `R001`–`R120`, `D0001`–`D3000`)
- `group_orders` (1) → (N) contributor entries with invite code and organizer lock.

## Order Lifecycle Simulator

```
PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED
   └────────┴───────────┴──→ CANCELLED (permitted only before OUT_FOR_DELIVERY)
```

`OrderLifecycleSimulator` polls non-terminal orders on a configurable interval (`ORDER_SIMULATOR_INTERVAL_MS`), validates transitions against `ORDER_STATUS_TRANSITIONS`, performs conditional atomic updates (`status: currentStatus`) so cancelled orders are never resurrected, appends timestamped `statusHistory` entries, and broadcasts live SSE events to subscribed clients.

## Deployment Architecture

`docker-compose.yml` runs four services on an isolated bridge network:
- `mongo` (MongoDB 7 with persistent volume + health check + one-shot idempotent seed)
- `api` (Express Commerce API + Genie Agent + mounted `/mcp`)
- `mcp` (Standalone Streamable HTTP MCP Server on `:4001`)
- `web` (Nginx serving production Vite bundle and reverse-proxying `/api` and `/mcp`)
