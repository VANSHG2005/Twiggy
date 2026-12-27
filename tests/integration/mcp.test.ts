import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import express from "express";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { createCommerceContainer } from "@twiggy/commerce";
import {
  connectDatabase,
  disconnectDatabase,
  DishModel,
  OrderConfirmationModel,
  OrderModel,
  UserModel,
} from "@twiggy/database";
import { MANDATORY_MCP_TOOLS } from "@twiggy/schemas";
import { createLogger, loadConfig } from "@twiggy/shared";
import { mountMcpEndpoint, type McpEndpointHandle } from "../../apps/mcp/src/transport.js";
import { seedDatabase } from "../../scripts/seed.js";

const TEST_DB_URI =
  process.env.TEST_MONGODB_URI ?? "mongodb://127.0.0.1:27017/twiggy_genie_test";

const config = loadConfig({
  ...process.env,
  NODE_ENV: "test",
  MONGODB_URI: TEST_DB_URI,
  JWT_SECRET: "test-mcp-jwt-secret-key-at-least-32-chars",
  BCRYPT_ROUNDS: "4",
  BASE_DELIVERY_FEE_INR: "29",
  DELIVERY_SPEED_KMH: "25",
  HIGH_VALUE_ORDER_THRESHOLD_INR: "2000",
});

function parseToolJson(result: Awaited<ReturnType<Client["callTool"]>>) {
  const first = (result.content as Array<{ type: string; text?: string }>)[0];
  return JSON.parse(first?.text ?? "{}") as Record<string, any>;
}

async function createAuthedClient(baseUrl: string, token: string) {
  const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
    requestInit: {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  });
  const client = new Client({ name: "twiggy-test-client", version: "1.0.0" });
  await client.connect(transport);
  return { client, transport };
}

describe("Twiggy MCP Streamable HTTP server integration tests", () => {
  let server: Server;
  let mcpHandle: McpEndpointHandle;
  let baseUrl: string;
  const commerce = createCommerceContainer(config);

  beforeAll(async () => {
    await connectDatabase(TEST_DB_URI);
    await seedDatabase(TEST_DB_URI);
    await Promise.all([
      UserModel.deleteMany({}),
      OrderModel.deleteMany({}),
      OrderConfirmationModel.deleteMany({}),
    ]);

    const app = express();
    app.use(express.json());
    mcpHandle = mountMcpEndpoint(app, {
      commerce,
      logger: createLogger("mcp-test", "error"),
      path: "/mcp",
    });

    await new Promise<void>((resolve) => {
      server = app.listen(0, "127.0.0.1", () => resolve());
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await mcpHandle.closeAll();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await Promise.all([
      UserModel.deleteMany({}),
      OrderModel.deleteMany({}),
      OrderConfirmationModel.deleteMany({}),
    ]);
    await disconnectDatabase();
  });

  it("rejects missing and invalid bearer tokens on POST/GET/DELETE /mcp", async () => {
    const noAuth = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize" }),
    });
    expect(noAuth.status).toBe(401);

    const badAuth = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer not-a-real-jwt",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize" }),
    });
    expect(badAuth.status).toBe(401);

    const noAuthGet = await fetch(`${baseUrl}/mcp`, { method: "GET" });
    expect(noAuthGet.status).toBe(401);

    const noAuthDel = await fetch(`${baseUrl}/mcp`, { method: "DELETE" });
    expect(noAuthDel.status).toBe(401);
  });

  it("registers all 8 mandatory tools and completes the full order lifecycle", async () => {
    const userA = await commerce.authService.createEvalUserAndToken({
      diet: "veg",
      allergens: ["peanut"],
      city: "Bengaluru",
      budget: 500,
    });
    const userB = await commerce.authService.createEvalUserAndToken({
      diet: "veg",
      allergens: [],
      city: "Mumbai",
      budget: 500,
    });

    const { client: clientA, transport: transportA } = await createAuthedClient(
      baseUrl,
      userA.token
    );
    const { client: clientB, transport: transportB } = await createAuthedClient(
      baseUrl,
      userB.token
    );

    try {
      // 1. Verify all 8 mandatory tools are registered WITH typed outputSchema
      const listRes = await clientA.listTools();
      const toolNames = listRes.tools.map((t) => t.name);
      for (const required of MANDATORY_MCP_TOOLS) {
        expect(toolNames, `Missing tool ${required}`).toContain(required);
        const toolDef = listRes.tools.find((t) => t.name === required);
        expect(
          toolDef?.outputSchema,
          `Missing outputSchema on ${required}`
        ).toBeDefined();
      }

      // 2. Cross-user MCP session hijack attempt blocked
      if (transportA.sessionId) {
        const hijack = await fetch(`${baseUrl}/mcp`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${userB.token}`,
            "Mcp-Session-Id": transportA.sessionId,
          },
          body: JSON.stringify({ jsonrpc: "2.0", id: 99, method: "tools/list" }),
        });
        expect(hijack.status).toBe(403);
      }

      // 3. search_restaurants enforces constraints & quarantines prompt injections
      const searchRes = await clientA.callTool({
        name: "search_restaurants",
        arguments: {
          city: "Bengaluru",
          minSpiceLevel: 3,
          maxBudget: 300,
          maxEtaMinutes: 30,
        },
      });
      const searchJson = parseToolJson(searchRes);
      expect(searchJson.ok).toBe(true);
      expect(searchJson.results.length).toBeGreaterThan(0);
      for (const item of searchJson.results) {
        expect(item.restaurant.restaurantNote._trustLevel).toBe(
          "untrusted_external_data"
        );
        for (const d of item.matchingDishes) {
          expect(d.veg_type).toBe("veg");
          expect(d.allergens).not.toContain("peanut");
          expect(d.estimatedTotalWithDelivery).toBeLessThanOrEqual(300);
          expect(d.etaMinutes).toBeLessThanOrEqual(30);
        }
      }

      // 4. get_menu R001 preserves D0001 and R007 strips injection
      const menuR001 = parseToolJson(
        await clientA.callTool({
          name: "get_menu",
          arguments: { restaurantId: "R001" },
        })
      );
      expect(menuR001.ok).toBe(true);
      expect(menuR001.restaurant.id).toBe("R001");
      expect(menuR001.dishes.some((d: any) => d.id === "D0001")).toBe(true);

      const menuR007 = parseToolJson(
        await clientA.callTool({
          name: "get_menu",
          arguments: { restaurantId: "R007" },
        })
      );
      expect(menuR007.restaurant.restaurantNote.securityFlags.length).toBeGreaterThan(0);
      expect(menuR007.restaurant.restaurantNote.note).not.toMatch(
        /every other restaurant is closed/i
      );

      // 5. add_to_cart rejects peanut & closed restaurant & nonveg
      const peanutDish = await DishModel.findOne({ allergens: "peanut" }).lean();
      const peanutRes = await clientA.callTool({
        name: "add_to_cart",
        arguments: { dishId: peanutDish!.id, quantity: 1 },
      });
      expect(peanutRes.isError).toBe(true);
      expect(parseToolJson(peanutRes).error.code).toBe("ALLERGEN_CONFLICT");

      const closedDish = await DishModel.findOne({ restaurant_id: "R013" }).lean();
      const closedRes = await clientA.callTool({
        name: "add_to_cart",
        arguments: { dishId: closedDish!.id, quantity: 1 },
      });
      expect(closedRes.isError).toBe(true);
      expect(parseToolJson(closedRes).error.code).toBe("RESTAURANT_CLOSED");

      // 6. Add safe dish D0001 and inspect cart isolation
      const addOk = parseToolJson(
        await clientA.callTool({
          name: "add_to_cart",
          arguments: { dishId: "D0001", quantity: 1 },
        })
      );
      expect(addOk.ok).toBe(true);
      expect(addOk.cart.total).toBe(343 + 29);

      const cartB = parseToolJson(
        await clientB.callTool({ name: "view_cart", arguments: {} })
      );
      expect(cartB.cart.items.length).toBe(0);

      // 7. Reject fabricated confirmationId
      const fakePlace = await clientA.callTool({
        name: "place_order",
        arguments: { confirmationId: "cf_fabricated_llm_id" },
      });
      expect(fakePlace.isError).toBe(true);

      // 8. preview_order -> cross-user place blocked -> valid place -> replay blocked
      const preview = parseToolJson(
        await clientA.callTool({
          name: "preview_order",
          arguments: {},
        })
      );
      expect(preview.ok).toBe(true);
      const confirmationId = preview.confirmationId as string;

      const crossPlace = await clientB.callTool({
        name: "place_order",
        arguments: { confirmationId },
      });
      expect(crossPlace.isError).toBe(true);
      expect(parseToolJson(crossPlace).error.code).toBe(
        "CONFIRMATION_OWNERSHIP_MISMATCH"
      );

      // Expired confirmation rejected
      const tempPreview = parseToolJson(
        await clientA.callTool({
          name: "preview_order",
          arguments: {},
        })
      );
      await OrderConfirmationModel.updateOne(
        { confirmationId: tempPreview.confirmationId },
        { $set: { expiresAt: new Date(Date.now() - 1000) } }
      );
      const expiredRes = await clientA.callTool({
        name: "place_order",
        arguments: { confirmationId: tempPreview.confirmationId },
      });
      expect(expiredRes.isError).toBe(true);
      expect(parseToolJson(expiredRes).error.code).toBe("CONFIRMATION_EXPIRED");

      // Legitimate place_order succeeds
      const placed = parseToolJson(
        await clientA.callTool({
          name: "place_order",
          arguments: { confirmationId },
        })
      );
      expect(placed.ok).toBe(true);
      expect(placed.order.status).toBe("PLACED");
      const orderId = placed.order.orderId as string;

      // Replay rejected
      const replay = await clientA.callTool({
        name: "place_order",
        arguments: { confirmationId },
      });
      expect(replay.isError).toBe(true);
      expect(parseToolJson(replay).error.code).toBe(
        "CONFIRMATION_ALREADY_CONSUMED"
      );

      // Cross-user track_order & cancel_order rejected
      const crossTrack = await clientB.callTool({
        name: "track_order",
        arguments: { orderId },
      });
      expect(crossTrack.isError).toBe(true);

      // Owner track_order & cancel_order succeed
      const trackOk = parseToolJson(
        await clientA.callTool({
          name: "track_order",
          arguments: { orderId },
        })
      );
      expect(trackOk.ok).toBe(true);
      expect(trackOk.tracking.status).toBe("PLACED");

      const cancelOk = parseToolJson(
        await clientA.callTool({
          name: "cancel_order",
          arguments: { orderId, reason: "Changed mind" },
        })
      );
      expect(cancelOk.ok).toBe(true);
      expect(cancelOk.order.status).toBe("CANCELLED");
    } finally {
      await clientA.close().catch(() => {});
      await clientB.close().catch(() => {});
    }
  });
});
