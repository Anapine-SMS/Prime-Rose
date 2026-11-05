// Geofence utilities for staff attendance verification.

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export function distanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  return haversineDistanceKm(lat1, lng1, lat2, lng2) * 1000;
}

export function withinRadiusMeters(
  lat: number,
  lng: number,
  schoolLat: number,
  schoolLng: number,
  radiusMeters: number,
  accuracyMeters = 0,
): { within: boolean; distanceM: number } {
  const d = distanceMeters(lat, lng, schoolLat, schoolLng);
  // Phone GPS readings are estimates, not exact points. Treat a point as
  // inside when its reported accuracy circle overlaps the configured fence,
  // with a 50 m cap so a very poor fix cannot create a huge virtual fence.
  const gpsMargin = Number.isFinite(accuracyMeters) ? Math.min(Math.max(accuracyMeters, 0), 50) : 0;
  return { within: d <= radiusMeters + gpsMargin, distanceM: Math.round(d * 100) / 100 };
}
