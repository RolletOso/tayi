import type { SupabaseClient } from "@supabase/supabase-js";
import type { Leg, Stop } from "./types";

export type LiveCategory = { label: string; icon: string; examples: string[] };
export type LiveNetwork = {
  stops: Stop[];
  legs: Leg[];
  vehicleInfo: Record<string, string>;
  vehicleIdsByName: Record<string, string>;
  categories: LiveCategory[];
};

type Row = Record<string, any>;

function isTrycycleVehicle(name: string): boolean {
  return /tricycle|trycycle|keke/i.test(name);
}

function requiredResult<T extends { data: any; error: any }>(result: T, label: string) {
  if (result.error) throw new Error(`Could not load ${label}: ${result.error.message}`);
  return (result.data || []) as Row[];
}

/**
 * Loads only rider-visible, approved transport data. RLS remains the source
 * of authority; explicit filters make the intended public dataset clear.
 */
export async function fetchLiveNetwork(db: SupabaseClient): Promise<LiveNetwork> {
  const [placeResult, aliasResult, linkResult, stopResult, vehicleResult, legResult, fareResult] =
    await Promise.all([
      db.from("places").select("id,name,category,area").eq("is_approved", true).order("name"),
      db.from("place_aliases").select("place_id,alias").order("alias"),
      db.from("place_stops").select("place_id,stop_id,walking_minutes"),
      db.from("stops").select("id,name,area,boarding_hint").eq("is_approved", true).order("name"),
      db.from("vehicle_types").select("id,name,min_capacity,max_capacity,sort_order").order("sort_order"),
      db.from("legs").select("id,from_stop_id,to_stop_id,vehicle_type_id,heading,landmarks,min_minutes,max_minutes,trycycle_allowed")
        .eq("is_approved", true),
      db.from("fares").select("id,leg_id,vehicle_type_id,fare_type,min_amount,max_amount,currency,last_confirmed_at")
        .eq("is_approved", true)
    ]);

  const places = requiredResult(placeResult, "approved places");
  const aliases = requiredResult(aliasResult, "place aliases");
  const links = requiredResult(linkResult, "place-to-stop links");
  const stopRows = requiredResult(stopResult, "approved stops");
  const vehicleRows = requiredResult(vehicleResult, "vehicle types");
  const legRows = requiredResult(legResult, "approved routes");
  const fareRows = requiredResult(fareResult, "approved fares");

  const placeById = new Map(places.map((place) => [String(place.id), place]));
  const aliasesByPlace = new Map<string, string[]>();
  for (const row of aliases) {
    const key = String(row.place_id);
    aliasesByPlace.set(key, [...(aliasesByPlace.get(key) || []), String(row.alias)]);
  }

  const placeNamesByStop = new Map<string, string[]>();
  for (const link of links) {
    const place = placeById.get(String(link.place_id));
    if (!place) continue;
    const stopId = String(link.stop_id);
    const labels = [String(place.name), ...(aliasesByPlace.get(String(place.id)) || [])];
    placeNamesByStop.set(stopId, [...(placeNamesByStop.get(stopId) || []), ...labels]);
  }

  const stops: Stop[] = stopRows.map((row) => ({
    id: String(row.id),
    name: String(row.name),
    area: String(row.area || ""),
    landmark: String(row.boarding_hint || row.name),
    aliases: [...new Set(placeNamesByStop.get(String(row.id)) || [])]
  }));

  const stopsById = new Map(stops.map((stop) => [stop.id, stop]));
  const vehiclesById = new Map(vehicleRows.map((vehicle) => [String(vehicle.id), String(vehicle.name)]));
  const vehicleInfo: Record<string, string> = {};
  const vehicleIdsByName: Record<string, string> = {};
  for (const vehicle of vehicleRows) {
    const min = vehicle.min_capacity;
    const max = vehicle.max_capacity;
    vehicleInfo[String(vehicle.name)] =
      min == null && max == null ? "Passenger capacity not specified" :
      min === max ? `${min} passengers` :
      `${min ?? "?"}–${max ?? "?"} passengers`;
    vehicleIdsByName[String(vehicle.name)] = String(vehicle.id);
  }

  const faresByLegAndVehicle = new Map<string, Row[]>();
  for (const fare of fareRows) {
    if (String(fare.currency || "NGN").toUpperCase() !== "NGN") continue;
    const key = `${fare.leg_id}:${fare.vehicle_type_id}`;
    faresByLegAndVehicle.set(key, [...(faresByLegAndVehicle.get(key) || []), fare]);
  }

  const legs: Leg[] = legRows.flatMap((row) => {
    const from = stopsById.get(String(row.from_stop_id));
    const to = stopsById.get(String(row.to_stop_id));
    const vehicle = vehiclesById.get(String(row.vehicle_type_id));
    if (!from || !to || !vehicle) return [];
    // A route ban affects only the Keke / tricycle connection, not other
    // vehicle types that may serve the same pair of stops.
    if (isTrycycleVehicle(vehicle) && row.trycycle_allowed === false) return [];

    const candidates = faresByLegAndVehicle.get(`${row.id}:${row.vehicle_type_id}`) || [];
    // Rider-facing route estimates are for shared-seat transport. Do not
    // silently show charter pricing as an ordinary passenger fare.
    const selectedFares = candidates.filter((fare) => fare.fare_type === "shared_seat");
    const fare = selectedFares.length ? [
      Math.min(...selectedFares.map((item) => Number(item.min_amount))),
      Math.max(...selectedFares.map((item) => Number(item.max_amount)))
    ] as [number, number] : null;
    const lastConfirmedAt = selectedFares
      .map((item) => item.last_confirmed_at)
      .filter(Boolean)
      .sort()
      .at(-1);

    return [{
      id: String(row.id),
      from: from.id,
      to: to.id,
      vehicle,
      vehicleTypeId: String(row.vehicle_type_id),
      heading: String(row.heading || to.name),
      boardAt: from.landmark || from.name,
      dropAt: to.landmark || to.name,
      landmarks: Array.isArray(row.landmarks) ? row.landmarks.filter(Boolean).map(String) : [from.name, to.name],
      minutes: [
        row.min_minutes == null ? null : Number(row.min_minutes),
        row.max_minutes == null ? null : Number(row.max_minutes)
      ],
      fare,
      lastConfirmed: lastConfirmedAt ? String(lastConfirmedAt) : null
    }];
  });

  const categoriesByKey = new Map<string, string[]>();
  for (const place of places) {
    const category = String(place.category || "other");
    categoriesByKey.set(category, [...(categoriesByKey.get(category) || []), String(place.name)]);
  }
  const icons: Record<string, string> = {
    market: "🧺", school: "🎓", hospital: "🏥", transport_hub: "🚌",
    mall: "🏬", hotel: "🏨", other: "📍"
  };
  const categories = [...categoriesByKey.entries()].map(([category, examples]) => ({
    label: category.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase()),
    icon: icons[category] || icons.other,
    examples: examples.slice(0, 3)
  }));

  return { stops, legs, vehicleInfo, vehicleIdsByName, categories };
}
