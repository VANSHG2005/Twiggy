# Twiggy Genie — professional UI redesign master prompt

## UI comparison

This review is based on the current React source and public competitor descriptions. It does not include a logged-in, side-by-side visual test.

| Surface | Current Twiggy UI | Competitive direction |
| --- | --- | --- |
| Landing | Text-led hero, prompt input, cuisine chips and text-only restaurant cards. Technical MCP and dataset IDs appear prominently. | Lead with food discovery, appetizing imagery, delivery location and a clear Genie entry. Move technical details into developer documentation. |
| Explore | Filter controls, text-heavy cards and a slide-out menu. Ratings, ETA and dish names are available. | Give restaurants strong visual anchors, consistent metadata and fast filtering. Use a full menu view with clear item actions. |
| Genie | Conversation list, chat area, tool trace and cart sidebar. | Keep the distinctive AI workflow. Present recommendations as interactive food cards, with a persistent desktop cart and a mobile cart sheet. |
| Checkout | Preview modal with address, fee, total and confirmation. | Make the total and final action obvious. Show safety warnings and the extra high-value confirmation clearly. |
| Orders | Status timeline and live event subscription. | Emphasize current status, estimated arrival and order details. Handle delays, reconnecting and cancellation states. |
| Navigation | Top navigation, mobile menu and cart link to Genie. | Provide consistent routes and a cart accessible from every shopping surface. Make mobile navigation easy to reach. |
| Visual system | Warm neutral canvas, green accent, Plus Jakarta Sans, rounded cards and many small labels. | Retain the recognizable green identity while adding stronger typography, deliberate spacing, useful imagery and fewer decorative pills. |

### Public benchmarks

- [Zomato App Store listing](https://apps.apple.com/in/app/zomato-food-delivery-dining/id434613896) describes Veg Mode, AI ordering, restaurant photos and reviews, scheduled orders and tracking. Use these as discovery and ordering benchmarks.
- [Swiggy App Store listing](https://apps.apple.com/in/app/swiggy-food-instamart-dineout/id989540920) describes restaurant discovery, offers, payment options and real-time order updates.
- [Swiggy Food MCP reference](https://mcp.swiggy.com/builders/docs/reference/food/) describes menu variants, add-ons and cart operations. These inform customization UI when supported by the backend.
- [WCAG 2.2](https://www.w3.org/TR/WCAG22/) is the accessibility reference for the proposed interface.

These are public feature descriptions. The design below is an original proposal for Twiggy.

---

## Copy this prompt into your coding agent

Act as a senior product designer and frontend engineer. Redesign the existing Twiggy Genie web app into a polished, competitive Indian food-delivery experience. Deliver working responsive React screens using the existing Vite, TypeScript, Tailwind, React Router, TanStack Query and Zustand stack. Preserve the functioning commerce API, MCP tools, authentication, guardrails and confirmation flow. Read `docs/MASTER_PROMPT_PHASED.md` for backend priorities and `apps/web/src` for the current implementation.

### Product direction

Twiggy is a food discovery and ordering service across six Indian cities. Genie helps people find meals within their diet, allergy, price and delivery constraints. The primary audience is a hungry customer choosing a meal on a phone or laptop. Make browsing quick and Genie immediately discoverable. Keep technical tools available for developers without placing protocol details in the customer’s way.

Use an original visual identity with warm ivory backgrounds, forest green actions, rich dark text and restrained saffron accents for highlights. Keep the Twiggy Genie name. Favor appetizing, realistic food photography, clean editorial typography and clear hierarchy. Use Plus Jakarta Sans if available, with a reliable system fallback. Avoid stock AI gradients, glass panels, excessive shadows, oversized empty hero sections and repeated decorative badges.

### Phase 1 — audit and design system

1. Inspect every route, existing tokens, components, states and API response types. Capture desktop and mobile screenshots if the app can run. Record the current issues and planned changes in `docs/UI_DESIGN.md`.
2. Define reusable color, type, spacing, radius, elevation and motion tokens in Tailwind and CSS. Start from the existing green and ivory palette. Use a consistent 4/8 px spacing scale, readable body text and tabular prices. Establish distinct default, hover, focus, disabled, loading, warning and error states.
3. Build shared primitives for buttons, inputs, dialogs, sheets, cards, badges, skeletons, quantity controls and toast messages. Use Lucide icons consistently. Keep primary actions visually dominant.
4. Establish an asset strategy. Use locally bundled, licensed food images with responsive sizes and consistent cropping. Map images to actual dishes or use a clearly generic category image. Provide a graceful fallback and document sources. Never invent ratings, discounts, delivery times or verified claims.

### Phase 2 — landing and navigation

1. Create a compact header with the Twiggy mark, location selector, search entry, Genie, orders, account and cart. Show relevant controls based on authentication. Make the cart open a real cart view from all shopping pages.
2. Build a food-led first viewport with a confident headline, a short explanation and a prominent search or Genie input. Pair it with a carefully composed food image area. Include a clear ‘Explore restaurants’ action and a secondary Genie entry. Keep the main action visible on small screens.
3. Below the hero, show cuisine browsing and real featured restaurants using consistent image-led cards. Include actual cuisine, rating, city and available status. Move MCP documentation into a developer link in the footer. Avoid exposing dataset IDs as primary customer content.
4. On mobile, use a compact header and accessible bottom navigation where appropriate. Ensure fixed elements respect safe-area insets and never cover content.

### Phase 3 — discovery and menus

1. Make Explore the main browsing surface. Add a prominent search field, location context, sort control and filters for cuisine, price, diet, ETA and spice when supported by the API. Show active filters and an obvious reset action. Preserve filter state in the URL where practical.
2. Design a responsive restaurant grid with consistent image aspect ratios, names, cuisine, ratings, estimated delivery and availability. Display only data the backend supplies. Use a single column on narrow phones and expand naturally on larger screens.
3. Provide a restaurant menu page or spacious accessible sheet with restaurant information, searchable menu sections and dish rows. Show price, dietary indicator, spice and allergen information alongside clear Add and quantity controls. Explain blocked items without relying on color. Show unknown allergen information honestly.
4. If variants or offers are unavailable in the API, keep the UI ready for them without shipping nonfunctional controls. Document the required backend work.

### Phase 4 — Genie experience

1. Use a desktop layout with a compact conversation sidebar, flexible chat area and persistent cart. On mobile, use a cart button opening a sheet and a compact conversation selector. Keep the composer visible when the keyboard opens.
2. Create a welcoming empty state with a few short example requests. Render structured search results as real restaurant or dish cards when data is available. Provide Add, edit and preview actions through existing APIs and preserve the conversation.
3. Render streaming status, readable tool activity in a collapsed disclosure, retry controls, and clear distinction between assistant text and actual tool results. Avoid displaying raw tokens, internal prompts or sensitive addresses in traces.
4. Show active dietary constraints and budget with an accessible way to edit the profile. Preserve explicit user approval before placing an order. Display the exact cart, fees, address and ETA in the preview. Require the extra confirmation above ₹2,000. Never display a successful order until the API confirms it.
5. Handle failed tool calls, interrupted streams, empty results, ambiguous requests and unsafe dishes. Avoid promising allergy safety beyond available data. Show voice controls only when supported.

### Phase 5 — cart, checkout and tracking

1. Create a shared cart drawer or page with restaurant, item quantities, subtotal, delivery fee, total, ETA and checkout action. Explain conflicts when replacing a restaurant cart. Handle empty and stale carts.
2. Build a focused checkout preview with address, items, fee breakdown and explicit confirmation. Show changed prices or expired previews and offer a fresh preview. Do not add live payment controls until the backend supports them.
3. Improve Orders with clear active and past sections, an accessible status timeline, ETA, cancellation eligibility and receipts using available data. Label simulated tracking. Show connection and retry states for SSE.
4. Apply the same system to login, signup, profile and group orders. Use clear field labels, inline validation and helpful empty states. Preserve existing functionality.

### Phase 6 — quality and verification

1. Check at 360, 390, 768, 1024 and 1440 px widths. Verify no horizontal overflow, clipped text, overlapping sticky elements or unreachable actions. Check long names, large prices and zoom.
2. Meet WCAG 2.2 AA where applicable. Verify text contrast, keyboard navigation, visible focus, semantic headings, accessible names, dialog focus management, reduced motion and screen-reader announcements for cart updates.
3. Run the build and existing tests. Add Playwright coverage for browsing, filtering, adding and editing cart items, Genie preview and confirmation, high-value confirmation, order tracking and mobile navigation. Test loading, empty, error and offline states.
4. Render and inspect the actual screens at desktop and mobile sizes. Compare screenshots against the baseline. Fix issues found in the rendered UI. Measure image loading and bundle size, and lazy-load offscreen imagery.
5. Deliver a list of changed files, screenshots or visual evidence, test results and remaining backend dependencies. Report checks that could not run. Never claim a feature works if it is only a mock.

Work through the phases in order. Keep changes focused on the web UI, and coordinate any necessary API changes explicitly. Preserve existing user changes and do not publish or deploy without authorization.
