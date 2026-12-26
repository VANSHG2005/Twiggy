import { describe, expect, it } from "vitest";
import { EtaService, haversineDistanceKm } from "@twiggy/commerce";
import { CITY_CENTERS } from "@twiggy/shared";

describe("Delivery ETA Engine (Haversine)", () => {
  const etaService = new EtaService(25);

  it("computes deterministic zero distance for identical coordinates", () => {
    const center = CITY_CENTERS.Bengaluru;
    const dist = haversineDistanceKm(
      center.latitude,
      center.longitude,
      center.latitude,
      center.longitude
    );
    expect(dist).toBe(0);

    const eta = etaService.calculateEta({
      restaurantLat: center.latitude,
      restaurantLng: center.longitude,
      userLat: center.latitude,
      userLng: center.longitude,
      prepMinutes: 15,
    });
    expect(eta.distanceKm).toBe(0);
    expect(eta.travelMinutes).toBe(0);
    expect(eta.totalEtaMinutes).toBe(15);
  });

  it("calculates realistic Haversine distance and travel time for R001 in Bengaluru", () => {
    const center = CITY_CENTERS.Bengaluru;
    // R001: lat 13.04221, lng 77.61355, prep 10 min
    const eta = etaService.calculateEta({
      restaurantLat: 13.04221,
      restaurantLng: 77.61355,
      userLat: center.latitude,
      userLng: center.longitude,
      prepMinutes: 10,
    });
    expect(eta.distanceKm).toBeGreaterThan(7);
    expect(eta.distanceKm).toBeLessThan(9);
    expect(eta.travelMinutes).toBe(Math.ceil((eta.distanceKm / 25) * 60));
    expect(eta.totalEtaMinutes).toBe(10 + eta.travelMinutes);
    expect(eta.deliverySpeedKmh).toBe(25);
  });

  it("respects configurable delivery speed", () => {
    const fast = new EtaService(40);
    const slow = new EtaService(15);
    const coords = {
      restaurantLat: 13.0,
      restaurantLng: 77.6,
      userLat: 12.95,
      userLng: 77.55,
      prepMinutes: 12,
    };
    expect(fast.calculateEta(coords).totalEtaMinutes).toBeLessThan(
      slow.calculateEta(coords).totalEtaMinutes
    );
  });
});
