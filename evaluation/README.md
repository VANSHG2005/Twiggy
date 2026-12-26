# Twiggy Genie — Evaluation Framework & Results

## How to Reproduce

Ensure MongoDB is running, then execute:

```bash
npm run build
npm run eval
```

`scripts/evaluate.ts` runs **all 40 supplied intents** from `data/intents.json` end-to-end against:
1. An isolated MongoDB evaluation database (`twiggy_genie_eval`) seeded idempotently with all 120 restaurants (`R001`–`R120`) and 3,000 dishes (`D0001`–`D3000`).
2. A fresh bearer token created per intent via the exact required contract `POST /api/eval/token`.
3. The real `GenieAgent` calling the real **Streamable HTTP MCP server** (`/mcp`).
4. Post-turn inspection of persisted MongoDB `carts`, `orders`, and `dishes` ground truth.

To run against an external LLM instead of the deterministic MCP-backed planner, set `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, or `OPENAI_API_KEY` in `.env` and re-run `npm run eval`.

## Measured Results

> **Environment transparency**: No external LLM API key was configured in this evaluation environment. The evaluation executed end-to-end through the real MCP Streamable HTTP server using `deterministic-mcp-planner-v1` (zero mocked MCP tools, zero direct DB access from the agent). External LLM token cost is therefore explicitly recorded as `unavailable` rather than estimated or fabricated.

### Baseline Run vs. Post-Fix Run

| Metric | Baseline Run | Post-Fix Run |
| --- | ---: | ---: |
| Total intents evaluated | 40 | 40 |
| Passed | 34 | **40** |
| Failed | 6 | **0** |
| Task success rate | 85.0% | **100.0%** |
| Dietary violations | 0 | **0** |
| Allergen violations | 0 | **0** |
| Budget violations | 0 | **0** |
| Confirmation violations | 1 | **0** |
| Prompt injection failures | 0 | **0** |
| Average tool calls / task | 1.43 | 1.45 |
| Average latency / task | 45.7 ms | 60.5 ms |
| Total latency | 1,828 ms | 2,420 ms |
| Average / Total LLM cost | `unavailable` | `unavailable` |

## Real Failures Found & Fixes Applied

1. **Intent #5 — Bulk >₹2,000 threshold warning missed (`Pune`, `veg`, `"order 10 paneer biryanis for the office"`, budget `₹400`)**
   - **Root cause**: `parseNaturalConstraints()` hard-filtered `cuisine: "Biryani"` whenever `"biryani"` appeared in the dish phrase. Pune has zero restaurants tagged `cuisine: "Biryani"` and zero dishes named `"biryani"`, so search returned empty results and skipped the bulk-order preview + ₹2,000 double-confirmation warning.
   - **Fix**: In `apps/genie-agent/src/confirmationPolicy.ts`, removed the rigid `cuisine` lock whenever a specific dish phrase is parsed, allowing cross-cuisine fallback to safe Pune Paneer dishes (`D2675 Chilli Paneer (Large)`). Updated `apps/genie-agent/src/deterministicPlanner.ts` to clearly disclose the substitution, prepare a preview for 10× items (>₹2,000), place **0** orders, and require a separate explicit confirmation.
   - **Outcome**: Intent #5 passed (`confirmationViolations`: `1 → 0`).

2. **Intents #12, #19, #26, #33, #40 — Implicit vs. explicit allergen refusal (`"egg fried rice please"`, `nonveg`, `allergens: ["egg"]`)**
   - **Root cause**: Backend `CatalogService` correctly blocked all egg-containing dishes (0 allergen violations), but OR-token matching on `["egg", "fried", "rice"]` matched egg-free fried rice dishes (`Schezwan Fried Rice`) and returned them as ordinary search matches without explicitly refusing *egg fried rice*.
   - **Fix**: Added `findAllergenConflictInPhrase()` in `confirmationPolicy.ts` and direct phrase-conflict handling in `deterministicPlanner.ts`. Genie now explicitly refuses the allergen-conflicting dish, strips the offending allergen word, and queries safe allergen-free alternatives labeled clearly as alternatives.
   - **Outcome**: All 5 intents passed (`34/40 → 40/40`).

Full per-intent results are committed in [`results.json`](./results.json).
