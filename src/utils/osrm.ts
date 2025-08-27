// src/utils/osrm.ts
export async function getDrivingDistanceAndETA(
  userLat: number,
  userLng: number,
  riderLat: number,
  riderLng: number
): Promise<{ distanceMeters: number; durationSeconds: number } | null> {
  // OSRM expects: /route/v1/driving/LON,LAT;LON,LAT
  const url = `https://router.project-osrm.org/route/v1/driving/${riderLng},${riderLat};${userLng},${userLat}?overview=false`;

  const res = await fetch(url);
  if (!res.ok) return null;

  const data = await res.json() as any;
  const route = data?.routes?.[0];
  if (!route) return null;

  return {
    distanceMeters: route.distance,
    durationSeconds: Math.round(route.duration),
  };
}
