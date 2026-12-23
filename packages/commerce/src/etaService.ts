import { DEFAULT_DELIVERY_SPEED_KMH, type EtaBreakdown } from "@twiggy/shared";

const EARTH_RADIUS_KM = 6371;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Computes great-circle distance in kilometers using the Haversine formula.
 */
export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

export class EtaService {
  private readonly deliverySpeedKmh: number;

  constructor(deliverySpeedKmh = DEFAULT_DELIVERY_SPEED_KMH) {
    this.deliverySpeedKmh = Math.max(5, deliverySpeedKmh);
  }

  public getSpeedKmh(): number {
    return this.deliverySpeedKmh;
  }

  public calculateDistanceKm(
    fromLat: number,
    fromLng: number,
    toLat: number,
    toLng: number
  ): number {
    const raw = haversineDistanceKm(fromLat, fromLng, toLat, toLng);
    return Math.round(raw * 100) / 100;
  }

  public calculateEta(params: {
    restaurantLat: number;
    restaurantLng: number;
    userLat: number;
    userLng: number;
    prepMinutes: number;
  }): EtaBreakdown {
    const distanceKm = this.calculateDistanceKm(
      params.restaurantLat,
      params.restaurantLng,
      params.userLat,
      params.userLng
    );
    const travelMinutes =
      distanceKm === 0
        ? 0
        : Math.ceil((distanceKm / this.deliverySpeedKmh) * 60);
    const prepMinutes = Math.max(1, Math.round(params.prepMinutes));
    const totalEtaMinutes = prepMinutes + travelMinutes;

    return {
      prepMinutes,
      travelMinutes,
      distanceKm,
      totalEtaMinutes,
      deliverySpeedKmh: this.deliverySpeedKmh,
    };
  }
}
