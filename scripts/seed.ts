import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  connectDatabase,
  disconnectDatabase,
  DishModel,
  RestaurantModel,
} from "@twiggy/database";
import { createLogger, loadConfig } from "@twiggy/shared";

const logger = createLogger("seed");

interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[] | null;
  price: number;
  prep_minutes: number;
  rating: number;
}

export function resolveDataDir(): string {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(currentDir, "../data"),
    path.resolve(process.cwd(), "data"),
    "/app/data",
  ];
  for (const dir of candidates) {
    if (
      fs.existsSync(path.join(dir, "restaurants.json")) &&
      fs.existsSync(path.join(dir, "dishes.json"))
    ) {
      return dir;
    }
  }
  throw new Error(
    `Could not locate dataset files (restaurants.json, dishes.json). Checked: ${candidates.join(", ")}`
  );
}

export async function seedDatabase(mongoUri: string): Promise<{
  restaurantsUpserted: number;
  restaurantsMatched: number;
  restaurantsTotal: number;
  dishesUpserted: number;
  dishesMatched: number;
  dishesTotal: number;
  closedRestaurants: number;
  cities: string[];
}> {
  const dataDir = resolveDataDir();
  const restaurantsRaw = JSON.parse(
    fs.readFileSync(path.join(dataDir, "restaurants.json"), "utf8")
  ) as RawRestaurant[];
  const dishesRaw = JSON.parse(
    fs.readFileSync(path.join(dataDir, "dishes.json"), "utf8")
  ) as RawDish[];

  if (restaurantsRaw.length !== 120) {
    logger.warn("Unexpected restaurant count in dataset", {
      count: restaurantsRaw.length,
    });
  }
  if (dishesRaw.length !== 3000) {
    logger.warn("Unexpected dish count in dataset", {
      count: dishesRaw.length,
    });
  }

  // Validate referential integrity and ID preservation
  const restaurantIdSet = new Set(restaurantsRaw.map((r) => r.id));
  for (const dish of dishesRaw) {
    if (!restaurantIdSet.has(dish.restaurant_id)) {
      throw new Error(
        `Dish ${dish.id} references unknown restaurant_id ${dish.restaurant_id}`
      );
    }
  }

  await connectDatabase(mongoUri);

  // Idempotent upserts keyed on original dataset IDs (R001-R120, D0001-D3000)
  const restaurantOps = restaurantsRaw.map((r) => ({
    updateOne: {
      filter: { id: r.id },
      update: {
        $set: {
          id: r.id,
          name: r.name,
          city: r.city,
          cuisine: r.cuisine,
          description: r.description,
          lat: r.lat,
          lng: r.lng,
          rating: r.rating,
          open_hours: r.open_hours,
          is_open: r.is_open,
          price_band: r.price_band,
        },
      },
      upsert: true,
    },
  }));

  const dishOps = dishesRaw.map((d) => ({
    updateOne: {
      filter: { id: d.id },
      update: {
        $set: {
          id: d.id,
          restaurant_id: d.restaurant_id,
          name: d.name,
          veg_type: d.veg_type,
          jain_friendly: d.jain_friendly,
          spice_level: d.spice_level,
          allergens: Array.isArray(d.allergens) ? d.allergens : null,
          price: d.price,
          prep_minutes: d.prep_minutes,
          rating: d.rating,
        },
      },
      upsert: true,
    },
  }));

  const restResult = await RestaurantModel.bulkWrite(restaurantOps, {
    ordered: false,
  });
  const dishResult = await DishModel.bulkWrite(dishOps, { ordered: false });

  await RestaurantModel.syncIndexes();
  await DishModel.syncIndexes();

  const [restaurantsTotal, dishesTotal, closedRestaurants, cities] =
    await Promise.all([
      RestaurantModel.countDocuments(),
      DishModel.countDocuments(),
      RestaurantModel.countDocuments({ is_open: false }),
      RestaurantModel.distinct("city"),
    ]);

  return {
    restaurantsUpserted: restResult.upsertedCount,
    restaurantsMatched: restResult.matchedCount,
    restaurantsTotal,
    dishesUpserted: dishResult.upsertedCount,
    dishesMatched: dishResult.matchedCount,
    dishesTotal,
    closedRestaurants,
    cities: cities.sort(),
  };
}

function loadDotEnvIfPresent(): void {
  const envPath = path.resolve(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    const val = line.slice(eqIdx + 1).trim();
    if (process.env[key] === undefined) {
      process.env[key] = val.replace(/^["']|["']$/g, "");
    }
  }
}

const isDirectRun =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) ===
    path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  loadDotEnvIfPresent();
  const config = loadConfig();
  seedDatabase(config.mongoUri)
    .then(async (summary) => {
      logger.info("Twiggy Genie dataset seed completed", summary);
      await disconnectDatabase();
      process.exit(0);
    })
    .catch(async (err) => {
      logger.error("Seed failed", {
        message: err instanceof Error ? err.message : String(err),
      });
      await disconnectDatabase();
      process.exit(1);
    });
}
