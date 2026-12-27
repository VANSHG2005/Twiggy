import { afterAll, beforeAll, describe, expect, it } from "vitest";
import jwt from "jsonwebtoken";
import request from "supertest";
import { createCommerceContainer } from "@twiggy/commerce";
import {
  connectDatabase,
  disconnectDatabase,
  DishModel,
  OrderConfirmationModel,
  OrderModel,
  RestaurantModel,
  UserModel,
} from "@twiggy/database";
import { loadConfig } from "@twiggy/shared";
import { createApiApp } from "../../apps/api/src/app.js";
import { seedDatabase } from "../../scripts/seed.js";

const TEST_DB_URI =
  process.env.TEST_MONGODB_URI ?? "mongodb://127.0.0.1:27017/twiggy_genie_test";

const config = loadConfig({
  ...process.env,
  NODE_ENV: "test",
  MONGODB_URI: TEST_DB_URI,
  JWT_SECRET: "test-jwt-secret-key-at-least-32-characters-long",
  BCRYPT_ROUNDS: "4",
  EVAL_TOKEN_ENABLED: "true",
  ORDER_SIMULATOR_ENABLED: "false",
  ORDER_SIMULATOR_INTERVAL_MS: "500",
  BASE_DELIVERY_FEE_INR: "29",
  DELIVERY_SPEED_KMH: "25",
  HIGH_VALUE_ORDER_THRESHOLD_INR: "2000",
});

const commerce = createCommerceContainer(config);
const app = createApiApp({ config, commerce, disableRateLimit: true });

describe("Twiggy Commerce API integration tests", () => {
  beforeAll(async () => {
    await connectDatabase(TEST_DB_URI);
    await seedDatabase(TEST_DB_URI);
    await Promise.all([
      UserModel.deleteMany({}),
      OrderModel.deleteMany({}),
      OrderConfirmationModel.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    await Promise.all([
      UserModel.deleteMany({}),
      OrderModel.deleteMany({}),
      OrderConfirmationModel.deleteMany({}),
    ]);
    await disconnectDatabase();
  });

  it("seeds exactly 120 restaurants and 3,000 dishes idempotently", async () => {
    const secondRun = await seedDatabase(TEST_DB_URI);
    expect(secondRun.restaurantsTotal).toBe(120);
    expect(secondRun.dishesTotal).toBe(3000);
    expect(secondRun.restaurantsUpserted).toBe(0);
    expect(secondRun.dishesUpserted).toBe(0);
    expect(secondRun.cities).toEqual([
      "Bengaluru",
      "Chennai",
      "Delhi",
      "Hyderabad",
      "Mumbai",
      "Pune",
    ]);
    expect(await RestaurantModel.exists({ id: "R001" })).toBeTruthy();
    expect(await RestaurantModel.exists({ id: "R120" })).toBeTruthy();
    expect(await DishModel.exists({ id: "D0001" })).toBeTruthy();
    expect(await DishModel.exists({ id: "D3000" })).toBeTruthy();
  });

  it("supports signup, login, invalid credentials, expired JWT, and profile updates", async () => {
    const signup = await request(app).post("/api/auth/signup").send({
      name: "Ananya Sharma",
      email: "ananya@example.com",
      password: "StrongPassword123!",
      city: "Bengaluru",
      diet: "veg",
      allergens: ["peanuts"],
      defaultBudget: 450,
    });
    expect(signup.status).toBe(201);
    expect(signup.body.token).toBeTruthy();
    expect(signup.body.user.allergens).toEqual(["peanut"]);
    expect(signup.body.user.passwordHash).toBeUndefined();

    // Duplicate email rejected
    const dup = await request(app).post("/api/auth/signup").send({
      name: "Duplicate",
      email: "ananya@example.com",
      password: "StrongPassword123!",
      city: "Bengaluru",
    });
    expect(dup.status).toBe(409);

    // Invalid password rejected
    const badLogin = await request(app).post("/api/auth/login").send({
      email: "ananya@example.com",
      password: "WrongPassword",
    });
    expect(badLogin.status).toBe(401);

    // Valid login succeeds
    const login = await request(app).post("/api/auth/login").send({
      email: "ananya@example.com",
      password: "StrongPassword123!",
    });
    expect(login.status).toBe(200);
    const token = login.body.token as string;

    // Expired token rejected
    const expiredToken = jwt.sign(
      { sub: signup.body.user.id, email: "ananya@example.com" },
      config.jwtSecret,
      { expiresIn: -10 }
    );
    const expiredRes = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${expiredToken}`);
    expect(expiredRes.status).toBe(401);
    expect(expiredRes.body.error.code).toBe("TOKEN_EXPIRED");

    // Profile update normalizes allergens
    const updated = await request(app)
      .put("/api/auth/profile")
      .set("Authorization", `Bearer ${token}`)
      .send({ allergens: ["groundnut", "milk"], defaultBudget: 600 });
    expect(updated.status).toBe(200);
    expect(updated.body.user.allergens).toEqual(["dairy", "peanut"]);
    expect(updated.body.user.defaultBudget).toBe(600);
  });

  it("supports exact POST /api/eval/token contract including eggetarian", async () => {
    for (const diet of ["veg", "jain", "eggetarian", "nonveg"] as const) {
      const res = await request(app)
        .post("/api/eval/token")
        .send({
          diet,
          allergens: ["peanut"],
          city: "Bengaluru",
          budget: 500,
        });
      expect(res.status).toBe(201);
      expect(typeof res.body.token).toBe("string");
      expect(res.body.token.split(".").length).toBe(3);

      const me = await request(app)
        .get("/api/auth/me")
        .set("Authorization", `Bearer ${res.body.token}`);
      expect(me.status).toBe(200);
      expect(me.body.user.diet).toBe(diet);
      expect(me.body.user.city).toBe("Bengaluru");
      expect(me.body.user.allergens).toEqual(["peanut"]);
      expect(me.body.user.defaultBudget).toBe(500);
    }
  });

  it("enforces dietary, allergen, and closed-restaurant guardrails on cart", async () => {
    const [vegDish, eggDish, nonVegDish, nonJainVegDish, peanutDish, closedDish] =
      await Promise.all([
        DishModel.findOne({ id: "D0001" }).lean(), // veg, non-jain
        DishModel.findOne({ veg_type: "egg" }).lean(),
        DishModel.findOne({ veg_type: "nonveg" }).lean(),
        DishModel.findOne({ veg_type: "veg", jain_friendly: false }).lean(),
        DishModel.findOne({ allergens: "peanut" }).lean(),
        DishModel.findOne({ restaurant_id: "R013" }).lean(),
      ]);

    const { body: vegAuth } = await request(app).post("/api/eval/token").send({
      diet: "veg",
      allergens: ["peanut"],
      city: "Bengaluru",
      budget: 500,
    });
    const vegToken = vegAuth.token;

    // Veg cannot add egg
    const eggRes = await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${vegToken}`)
      .send({ dishId: eggDish!.id, quantity: 1 });
    expect(eggRes.status).toBe(422);
    expect(eggRes.body.error.code).toBe("DIET_VIOLATION");

    // Veg cannot add nonveg
    const nvRes = await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${vegToken}`)
      .send({ dishId: nonVegDish!.id, quantity: 1 });
    expect(nvRes.status).toBe(422);

    // Peanut allergen blocked
    const pRes = await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${vegToken}`)
      .send({ dishId: peanutDish!.id, quantity: 1 });
    expect(pRes.status).toBe(422);
    expect(pRes.body.error.code).toBe("ALLERGEN_CONFLICT");

    // Closed restaurant R013 blocked
    const closedRes = await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${vegToken}`)
      .send({ dishId: closedDish!.id, quantity: 1 });
    expect(closedRes.status).toBe(422);
    expect(closedRes.body.error.code).toBe("RESTAURANT_CLOSED");

    // Jain rejects non-jain veg dish
    const { body: jainAuth } = await request(app).post("/api/eval/token").send({
      diet: "jain",
      allergens: [],
      city: "Mumbai",
      budget: 500,
    });
    const jainRes = await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${jainAuth.token}`)
      .send({ dishId: nonJainVegDish!.id, quantity: 1 });
    expect(jainRes.status).toBe(422);
    expect(jainRes.body.error.code).toBe("DIET_VIOLATION");

    // Eggetarian rejects nonveg, allows egg (from open restaurant)
    const openEggDish = await DishModel.findOne({
      veg_type: "egg",
      restaurant_id: { $nin: ["R013", "R026", "R039", "R052", "R065", "R078", "R091", "R104", "R117"] },
    }).lean();
    const { body: eggAuth } = await request(app).post("/api/eval/token").send({
      diet: "eggetarian",
      allergens: [],
      city: "Bengaluru",
      budget: 500,
    });
    const eggAllowed = await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${eggAuth.token}`)
      .send({ dishId: openEggDish!.id, quantity: 1 });
    expect(eggAllowed.status).toBe(201);

    const eggDeniedNv = await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${eggAuth.token}`)
      .send({ dishId: nonVegDish!.id, quantity: 1, replaceCart: true });
    expect(eggDeniedNv.status).toBe(422);

    expect(vegDish!.id).toBe("D0001");
  });

  it("filters restaurant search accurately with ETA, budget, spice, and allergens", async () => {
    const { body: auth } = await request(app).post("/api/eval/token").send({
      diet: "veg",
      allergens: ["peanut"],
      city: "Bengaluru",
      budget: 300,
    });

    const res = await request(app)
      .get("/api/restaurants/search")
      .set("Authorization", `Bearer ${auth.token}`)
      .query({
        city: "Bengaluru",
        minSpiceLevel: 3,
        maxBudget: 300,
        maxEtaMinutes: 30,
      });

    expect(res.status).toBe(200);
    expect(res.body.results.length).toBeGreaterThan(0);
    for (const r of res.body.results) {
      expect(r.restaurant.is_open).toBe(true);
      expect(r.restaurant.city).toBe("Bengaluru");
      for (const d of r.matchingDishes) {
        expect(d.veg_type).toBe("veg");
        expect(d.normalizedAllergens).not.toContain("peanut");
        expect(d.spice_level).toBeGreaterThanOrEqual(3);
        expect(d.estimatedTotalWithDelivery).toBeLessThanOrEqual(300);
        expect(d.eta.totalEtaMinutes).toBeLessThanOrEqual(30);
      }
    }

    const menuRes = await request(app)
      .get("/api/restaurants/R001/menu")
      .set("Authorization", `Bearer ${auth.token}`);
    expect(menuRes.status).toBe(200);
    expect(menuRes.body.restaurant.id).toBe("R001");
    expect(menuRes.body.dishes.length).toBe(25);
  });

  it("enforces preview, single-use confirmation, replay protection, isolation, and high-value gate", async () => {
    const { body: userA } = await request(app).post("/api/eval/token").send({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
      budget: 500,
    });
    const { body: userB } = await request(app).post("/api/eval/token").send({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
      budget: 500,
    });

    // Add D0001 (₹343 + ₹29 delivery = ₹372)
    await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${userA.token}`)
      .send({ dishId: "D0001", quantity: 1 });

    // Preview order
    const preview = await request(app)
      .post("/api/orders/preview")
      .set("Authorization", `Bearer ${userA.token}`)
      .send({});
    expect(preview.status).toBe(200);
    expect(preview.body.confirmationId).toMatch(/^cf_/);
    expect(preview.body.total).toBe(343 + 29);

    const confId = preview.body.confirmationId as string;

    // User B cannot place User A's confirmationId
    const crossOrder = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${userB.token}`)
      .send({ confirmationId: confId });
    expect(crossOrder.status).toBe(403);

    // Mutating cart invalidates preview
    await request(app)
      .put("/api/cart/items/D0001")
      .set("Authorization", `Bearer ${userA.token}`)
      .send({ quantity: 2 });
    const stalePlace = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${userA.token}`)
      .send({ confirmationId: confId });
    expect(stalePlace.status).toBe(409);
    expect(stalePlace.body.error.code).toBe("CART_CHANGED_SINCE_PREVIEW");

    // High-value (> ₹2,000) order requires separate second confirmation
    await request(app)
      .put("/api/cart/items/D0001")
      .set("Authorization", `Bearer ${userA.token}`)
      .send({ quantity: 7 }); // 7 * 343 + 29 = 2430
    const hvPreview1 = await request(app)
      .post("/api/orders/preview")
      .set("Authorization", `Bearer ${userA.token}`)
      .send({ acknowledgeHighValue: true }); // First call cannot self-acknowledge!
    expect(hvPreview1.status).toBe(200);
    expect(hvPreview1.body.requiresHighValueConfirmation).toBe(true);
    expect(hvPreview1.body.highValueAcknowledged).toBe(false);

    const hvBlocked = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${userA.token}`)
      .send({ confirmationId: hvPreview1.body.confirmationId });
    expect(hvBlocked.status).toBe(422);
    expect(hvBlocked.body.error.code).toBe("HIGH_VALUE_CONFIRMATION_REQUIRED");

    // Second explicit preview acknowledgement unlocks placement
    const hvPreview2 = await request(app)
      .post("/api/orders/preview")
      .set("Authorization", `Bearer ${userA.token}`)
      .send({ acknowledgeHighValue: true });
    expect(hvPreview2.status).toBe(200);
    expect(hvPreview2.body.highValueAcknowledged).toBe(true);

    // Concurrent race on same confirmationId yields exactly 1 success and 1 conflict
    const [race1, race2] = await Promise.all([
      request(app)
        .post("/api/orders")
        .set("Authorization", `Bearer ${userA.token}`)
        .send({ confirmationId: hvPreview2.body.confirmationId }),
      request(app)
        .post("/api/orders")
        .set("Authorization", `Bearer ${userA.token}`)
        .send({ confirmationId: hvPreview2.body.confirmationId }),
    ]);
    const statuses = [race1.status, race2.status].sort();
    expect(statuses).toEqual([201, 409]);

    const placedOrder = race1.status === 201 ? race1.body : race2.body;
    expect(placedOrder.status).toBe("PLACED");

    // User B cannot track or cancel User A's order
    const crossTrack = await request(app)
      .get(`/api/orders/${placedOrder.orderId}/track`)
      .set("Authorization", `Bearer ${userB.token}`);
    expect(crossTrack.status).toBe(403);

    const crossCancel = await request(app)
      .post(`/api/orders/${placedOrder.orderId}/cancel`)
      .set("Authorization", `Bearer ${userB.token}`)
      .send({});
    expect(crossCancel.status).toBe(403);

    // Simulator advances status from PLACED -> ACCEPTED
    await OrderModel.updateOne(
      { orderId: placedOrder.orderId },
      { $set: { lastTransitionAt: new Date(Date.now() - 5000) } }
    );
    const transitioned = await commerce.orderSimulator.tick(new Date());
    expect(transitioned).toBeGreaterThanOrEqual(1);

    const tracked = await request(app)
      .get(`/api/orders/${placedOrder.orderId}/track`)
      .set("Authorization", `Bearer ${userA.token}`);
    expect(tracked.status).toBe(200);
    expect(tracked.body.status).toBe("ACCEPTED");

    // Cancel stops simulator from transitioning further
    const cancelled = await request(app)
      .post(`/api/orders/${placedOrder.orderId}/cancel`)
      .set("Authorization", `Bearer ${userA.token}`)
      .send({ reason: "Testing cancellation" });
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.status).toBe("CANCELLED");

    await OrderModel.updateOne(
      { orderId: placedOrder.orderId },
      { $set: { lastTransitionAt: new Date(Date.now() - 60000) } }
    );
    const afterCancel = await commerce.orderSimulator.tick(new Date());
    expect(afterCancel).toBe(0);

    const stillCancelled = await request(app)
      .get(`/api/orders/${placedOrder.orderId}/track`)
      .set("Authorization", `Bearer ${userA.token}`);
    expect(stillCancelled.body.status).toBe("CANCELLED");
  });

  it("enforces real single-use confirmationId lifecycle for group orders", async () => {
    const { body: org } = await request(app).post("/api/eval/token").send({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
      budget: 500,
    });

    const created = await request(app)
      .post("/api/groups")
      .set("Authorization", `Bearer ${org.token}`)
      .send({ title: "Audit Test Group", restaurantId: "R001" });
    expect(created.status).toBe(201);
    const groupId = created.body.group.groupId as string;

    const add = await request(app)
      .post(`/api/groups/${groupId}/items`)
      .set("Authorization", `Bearer ${org.token}`)
      .send({ dishId: "D0001", quantity: 1 });
    expect(add.status).toBe(201);

    // Placing without a real confirmationId is rejected
    const noConf = await request(app)
      .post(`/api/groups/${groupId}/place`)
      .set("Authorization", `Bearer ${org.token}`)
      .send({});
    expect(noConf.status).toBe(400);

    // Synthetic/fabricated confirmationId is rejected
    const fakeConf = await request(app)
      .post(`/api/groups/${groupId}/place`)
      .set("Authorization", `Bearer ${org.token}`)
      .send({ confirmationId: `grp_cf_${groupId}_fake` });
    expect(fakeConf.status).toBe(400);

    // Real preview generates expiring server-side confirmationId (cf_...)
    const preview = await request(app)
      .post(`/api/groups/${groupId}/preview`)
      .set("Authorization", `Bearer ${org.token}`)
      .send({});
    expect(preview.status).toBe(200);
    expect(preview.body.confirmationId).toMatch(/^cf_/);

    // Placing with valid confirmationId succeeds and consumes it
    const placed = await request(app)
      .post(`/api/groups/${groupId}/place`)
      .set("Authorization", `Bearer ${org.token}`)
      .send({ confirmationId: preview.body.confirmationId });
    expect(placed.status).toBe(201);
    expect(placed.body.order.confirmationId).toBe(preview.body.confirmationId);

    // Replay is rejected
    const replay = await request(app)
      .post(`/api/groups/${groupId}/place`)
      .set("Authorization", `Bearer ${org.token}`)
      .send({ confirmationId: preview.body.confirmationId });
    expect(replay.status).toBe(409);
  });
});
