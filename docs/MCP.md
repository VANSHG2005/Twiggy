# Twiggy Genie — MCP Server Specification

## Endpoint

- **Mounted on Commerce API**: `http://localhost:4000/mcp`
- **Standalone MCP Service**: `http://localhost:4001/mcp`
- **Transport**: Official MCP TypeScript SDK (`@modelcontextprotocol/sdk`) **Streamable HTTP** (`POST`, `GET`, `DELETE /mcp`)
- **Authentication**: Required `Authorization: Bearer <JWT>` header on every request. Missing/invalid/expired tokens return HTTP `401`.

## Obtaining a Bearer Token (Evaluation / Testing)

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

Response:
```json
{
  "token": "eyJhbGciOiJIUzI1NiIs..."
}
```

Supported `diet` values: `veg`, `jain`, `eggetarian`, `nonveg`.

## Mandatory Tools (8)

| # | Tool Name | Purpose | Key Guardrails |
| - | --- | --- | --- |
| 1 | `search_restaurants` | Search restaurants and matching dishes by city, query, cuisine, diet, allergens, budget, rating, ETA, spice level. | Merges with user profile diet/allergens; excludes closed restaurants and unsafe dishes; sanitizes untrusted descriptions. |
| 2 | `get_menu` | Fetch restaurant details and full menu using dataset IDs (`R001`–`R120`, `D0001`–`D3000`). | Marks each dish's diet/allergen compatibility; quarantines untrusted description text. |
| 3 | `add_to_cart` | Add/update a dish (`dishId`, `quantity`, optional `mode: 'add' | 'set'`, `replaceCart`). | Verifies restaurant open, diet, allergens, uncertain allergen fail-closed, cross-restaurant consistency, recalculates totals. |
| 4 | `view_cart` | View the authenticated user's live cart, fees, ETA, and guardrail validation summary. | Scoped strictly to authenticated user. |
| 5 | `preview_order` | Validate cart, compute ETA & payable total, create expiring single-use `confirmationId`. | Never places an order. Flags `requiresHighValueConfirmation` when `total > ₹2,000`. |
| 6 | `place_order` | Atomically consume `confirmationId` and create the order. | Verifies owner, expiry, single-use, `cartHash`, diet, allergens, open status, budget, and ₹2,000 acknowledgement. |
| 7 | `track_order` | Return current order status, ETA, and timestamped status history. | Owner-only access. |
| 8 | `cancel_order` | Cancel an order if permitted by lifecycle (`PLACED`, `ACCEPTED`, `PREPARING`). | Owner-only access; halts simulator transitions. |

### Convenience Cart Editing Tools (3)

Shared through the exact same `CartService` and `GuardrailService`:
- `update_cart_item`: Update quantity (`0` removes the item).
- `remove_cart_item`: Remove an item by `itemId` or `dishId`.
- `clear_cart`: Empty the authenticated user's cart.

## Connecting External MCP Clients

### Claude Desktop / Cursor Configuration Example

Replace `<YOUR_JWT_TOKEN>` with a token issued by `POST /api/eval/token` or `POST /api/auth/login`. Never commit real tokens to git.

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

1. Select transport: **Streamable HTTP**.
2. URL: `http://localhost:4001/mcp` (or `http://localhost:4000/mcp`).
3. Add header: `Authorization: Bearer <YOUR_JWT_TOKEN>`.
4. Click **Connect** → list tools → invoke `search_restaurants`, `get_menu` (`R001`), `add_to_cart` (`D0001`), `preview_order`, and `place_order`.

## Session Lifecycle

1. Initial `POST /mcp` (`initialize` request) creates a dedicated `McpServer` + `StreamableHTTPServerTransport` bound to the authenticated `userId` and returns `Mcp-Session-Id`.
2. Subsequent `POST` / `GET` (SSE notifications) / `DELETE` requests include `Mcp-Session-Id` and the Bearer JWT.
3. The server verifies `session.userId === req.user.id` on every request to prevent cross-user session hijacking.
4. `DELETE /mcp` cleanly closes and disposes the session.
