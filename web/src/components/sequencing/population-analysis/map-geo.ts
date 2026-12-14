// Geography for the population analysis map, all from files Dharini already
// serves from /public, keyed by LGD code like the rest of the app:
//  - /maps/india.geojson          official outlines of all states (drawn
//                                 over the street tiles, whose border is
//                                 the international depiction)
//  - /data/india-states.json      state centres
//  - /data/india-districts.json   district centres
//  - /data/boundaries/<lgd>.json  one state's outline and district shapes,
//                                 loaded only for states with samples
import type {
  Feature,
  FeatureCollection,
  Geometry,
  MultiPolygon,
  Polygon,
} from "geojson";

export type LatLng = [number, number];

type Centre = { id: number; name: string; lat: number; lng: number };

export interface CentreLookup {
  states: Map<string, LatLng>;
  districts: Map<string, LatLng>;
}

export interface StateBoundary {
  stateLgd: string;
  outline: Feature<Geometry, { stateLgd: string }>;
  districts: FeatureCollection<
    Geometry,
    { stateLgd: string; districtLgd: string }
  >;
}

const requests = new Map<string, Promise<unknown>>();

// One request per file for the life of the page; a failed one is
// forgotten so the next attempt retries it.
function fetchJson<T>(url: string): Promise<T> {
  let request = requests.get(url) as Promise<T> | undefined;
  if (!request) {
    request = fetch(url).then((res) => {
      if (!res.ok) throw new Error(`${url}: ${res.status}`);
      return res.json() as Promise<T>;
    });
    request.catch(() => requests.delete(url));
    requests.set(url, request);
  }
  return request;
}

export function loadIndiaOutline(): Promise<FeatureCollection> {
  return fetchJson<FeatureCollection>("/maps/india.geojson");
}

export async function loadCentres(): Promise<CentreLookup> {
  const [states, districts] = await Promise.all([
    fetchJson<Centre[]>("/data/india-states.json"),
    fetchJson<Record<string, Centre[]>>("/data/india-districts.json"),
  ]);
  return {
    states: new Map(states.map((s) => [String(s.id), [s.lat, s.lng]])),
    districts: new Map(
      Object.values(districts)
        .flat()
        .map((d) => [String(d.id), [d.lat, d.lng]]),
    ),
  };
}

export async function loadStateBoundary(
  stateLgd: string,
): Promise<StateBoundary | null> {
  try {
    const file = await fetchJson<{
      state: Polygon | MultiPolygon;
      districts: Record<string, Polygon | MultiPolygon>;
    }>(`/data/boundaries/${encodeURIComponent(stateLgd)}.json`);
    return {
      stateLgd,
      outline: {
        type: "Feature",
        properties: { stateLgd },
        geometry: file.state,
      },
      districts: {
        type: "FeatureCollection",
        features: Object.entries(file.districts ?? {}).map(
          ([districtLgd, geometry]) => ({
            type: "Feature",
            properties: { stateLgd, districtLgd },
            geometry,
          }),
        ),
      },
    };
  } catch {
    // A state with no boundary file still gets its dots, just no shapes.
    return null;
  }
}

/** Centre of a polygon's bounding box: a fallback when no centre is listed. */
export function boundsCentre(geometry: Geometry): LatLng | null {
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  const visit = (coords: unknown): void => {
    if (!Array.isArray(coords)) return;
    if (typeof coords[0] === "number" && typeof coords[1] === "number") {
      const [lng, lat] = coords as number[];
      minLat = Math.min(minLat, lat);
      maxLat = Math.max(maxLat, lat);
      minLng = Math.min(minLng, lng);
      maxLng = Math.max(maxLng, lng);
      return;
    }
    coords.forEach(visit);
  };
  if ("coordinates" in geometry) visit(geometry.coordinates);
  return Number.isFinite(minLat)
    ? [(minLat + maxLat) / 2, (minLng + maxLng) / 2]
    : null;
}
