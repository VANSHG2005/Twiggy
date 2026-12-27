# Twiggy Genie — market-ready UI and functionality master prompt

Copy the prompt below into your coding agent. It supersedes the earlier UI-only prompt for this redesign. The broader backend audit remains in [MASTER_PROMPT_PHASED.md](./MASTER_PROMPT_PHASED.md).

---

Act as a senior product designer, frontend engineer and full-stack engineer. Implement a complete, polished, responsive food-delivery experience in the existing Twiggy Genie repository. Use the attached screenshot as evidence of the current Genie problem. Read the current source and preserve all in-progress changes. Deliver working flows, including any necessary compatible API changes, with visual and functional verification.

## Phase 0 — establish the real baseline

- Inspect `apps/web/src`, `apps/genie-agent`, `apps/api`, `apps/mcp` and shared schemas. Review current Git changes before editing. The landing and Explore pages already have image assets and new layouts. Check what actually exists before replacing components.
- Run the app in a safe local environment. Capture the landing, Explore, menu, Genie, cart, checkout, orders, auth, profile and group screens on desktop and mobile. Record any startup limitations.
- The screenshot shows a three-column chat with a long text list of dishes and an MCP disclosure above the answer. The cart contains Kadai Paneer at ₹409, ₹438 total and an estimated 38 minutes, while the visible request asks for spicy vegetarian food under ₹300 in 30 minutes with no peanuts. Investigate whether the cart is from an earlier turn or a different selection. Do not assume it was added by that request.
- Compare with public [Zomato](https://apps.apple.com/in/app/zomato-food-delivery-dining/id434613896) and [Swiggy](https://apps.apple.com/in/app/swiggy-food-instamart-dineout/id989540920) feature descriptions and [Swiggy Food tools](https://mcp.swiggy.com/builders/docs/reference/food/). Benchmark fast discovery, clear food information, easy cart editing and visible order progress. Develop an original Twiggy identity.

## Phase 1 — establish a coherent visual system

- Use warm ivory, white surfaces, deep forest green and restrained saffron accents. Keep Plus Jakarta Sans with system fallbacks. Make typography and spacing do the work. Use 16 px body text where practical, clear section headings and consistent prices.
- Define shared tokens for colors, type, spacing, borders, radii, shadows and motion. Consolidate buttons, fields, quantity steppers, cards, dialogs, drawers, notices, skeletons and empty states. Use one icon family and visible labels for important actions.
- Use food photography as a visual anchor. Audit existing local images and licensing. Use genuine matching dish images where available, clearly generic category imagery otherwise, with robust fallbacks. Never imply a stock photo is a verified photo of a specific restaurant dish.
- Avoid excessive pills, tiny text, heavy shadows, decorative gradients and repetitive nested boxes. Maintain consistent alignment and hierarchy across all routes.

## Phase 2 — redesign Genie as a shopping workspace

- At wide desktop sizes, use a compact, collapsible conversation sidebar, a flexible center and a cart panel around 320–360 px wide. Give the center enough room for food cards. At smaller widths collapse history and cart into accessible drawers. Use a dynamic viewport height and a composer that remains reachable above the mobile keyboard.
- Show an understated assistant identity and short response summary. Render recommendations as structured dish cards with image, dish name, restaurant, price including the relevant fee estimate, ETA, dietary indicator, spice level and actionable Add or quantity controls. Use a responsive list or grid based on available space. Prefer 3–5 useful results.
- Build a typed recommendation payload from authoritative tool results and carry it through chat responses, SSE and persisted history where needed. Support deterministic and live LLM modes. Do not extract IDs or prices from prose. Retain readable text fallback when structured results are unavailable.
- Put tool activity in a quiet, collapsed ‘Activity’ disclosure below the answer. Show friendly labels such as ‘Checked menus’ with technical details on demand. Keep raw tokens, private prompts and sensitive fields out of the UI.
- Surface active request constraints separately from profile defaults. In the screenshot case, show ‘Under ₹300 · Within 30 min · Vegetarian · No peanuts’. Clearly flag a pre-existing cart that exceeds the current request. Offer ‘Keep current cart’ and ‘Review alternatives’ where appropriate. Never silently clear or replace it.
- Ensure each card action targets the correct dish and restaurant. When switching restaurants would replace a cart, show what will be removed and request approval. Sync the cart after every mutation. Disable duplicate requests while pending and recover from errors.
- Support follow-ups such as ‘make it two’, ‘swap for less spicy’, ‘show cheaper options’ and ‘place the order’. Preserve constraints through edits. Ask one focused question if the reference is ambiguous.
- If no result satisfies every hard constraint, say so and offer explicit options for relaxing a constraint. Never label an over-budget, late, diet-incompatible or allergen-conflicting result as a match. Treat unknown allergen information as uncertain and enforce backend restrictions.

## Phase 3 — make discovery and menus feel like a food marketplace

- Landing should feature food-led imagery, location context, search and clear paths to Explore and Genie. Show real featured restaurants and cuisine categories. Keep engineering details in developer documentation.
- Explore should have search, useful sorting, cuisine/diet/price/ETA/spice filters, removable active filters and reset. Use consistent image-led restaurant cards with name, cuisine, rating, ETA and open status. Keep URL state for shareable searches.
- Restaurant menus should have a clear header, searchable sections, item photos where available, prices, dietary labels and allergen information. Provide fast Add and quantity controls with visible feedback. Explain unavailable items. Add variants and add-ons only when the backend supports their prices and safety metadata.
- Make location selection honest. City selection alone does not validate a delivery address. Show serviceability and ETA based on available coordinates. Label estimates and request an address when required.

## Phase 4 — complete the cart and checkout experience

- Provide a shared cart drawer or page from every shopping route. Show restaurant, items, quantities, item totals, fees, total and ETA. Offer clear empty, loading, invalid and stale states. Use server-calculated totals.
- Create a focused review step with delivery address, full price breakdown and explicit confirmation. Preserve server-issued confirmation IDs and revalidate after edits. Handle expired previews and changed prices by requesting a fresh review. Require the additional confirmation above ₹2,000.
- Handle uncertain placement outcomes by checking order status before offering a retry. Prevent duplicate submission. Keep real payment methods hidden until integrated. Label simulated checkout and tracking clearly.
- If payment support is added, implement a sandbox provider with verified callbacks, idempotency and failure states. Never collect or store raw card credentials in Twiggy.

## Phase 5 — finish the supporting journeys

- Orders should separate active and past orders, show current status, estimated arrival, timestamped progress, receipt and eligible cancellation. Handle SSE disconnects and reconnect with a status refresh. Show delays only when supported by real data.
- Profile should make address, diet, allergens and default budget easy to edit. Auth forms need labels, inline errors and preserved intended navigation after login. Group orders need clear organizer and contributor states and safe checkout.
- Add useful loading, empty, error and offline states throughout. Provide a working retry or next action. Remove dead controls. Preserve voice and Hinglish where supported, with permission and unsupported-browser states.

## Phase 6 — accessibility and responsive polish

- Verify 360, 390, 768, 1024, 1440 and 1920 px widths. Avoid overflow, clipped content, overlapping sticky bars and oversized empty columns. Test long restaurant names, long chat messages and large totals.
- Target [WCAG 2.2 AA](https://www.w3.org/TR/WCAG22/). Check contrast, keyboard access, focus visibility, accessible names, dialog focus trapping and restoration, reduced motion and screen-reader announcements for cart changes. Never rely on color alone.
- Use short, subtle transitions. Maintain clear focus and touch targets. Keep content usable at 200% zoom.

## Phase 7 — verify end to end

- Run the build, type checks and tests. Add Playwright tests for discovery, filters, menu actions, cart replacement, Genie recommendations, multi-turn edits, stale cart warnings, preview, explicit confirmation and order tracking.
- Include tests for the screenshot scenario, missing allergen data, no matching results, failed network requests and mobile navigation. Confirm that all displayed prices and ETA values come from current server data.
- Capture before/after screenshots at desktop and mobile widths. Inspect actual rendered screens, fix visual issues and rerun tests. Verify with both deterministic and live-model modes when credentials are available. Report any untested mode.
- Deliver changed files, test results, screenshots and remaining backend dependencies. Do not claim production readiness from visual polish alone. Do not publish or deploy without authorization.

## Definition of done

A customer can discover a suitable meal, understand why it matches their request, add or edit it, review the exact total and address, explicitly confirm, and track the order on desktop and mobile. The experience remains coherent when the current cart conflicts with a new request. Every visible control works or is clearly unavailable.
