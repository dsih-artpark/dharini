import type * as Leaflet from "leaflet";
import type React from "react";
import type { FeatureCollection, MultiPolygon, Polygon } from "geojson";
import { env } from "@/env";

export interface Wetland {
  id: string;
  state: string;
  district: string;
  name: string;
  lat: number;
  lng: number;
  areaHa?: number;
}
export interface PoultryFarm {
  id: string;
  state: string;
  district: string;
  name: string;
  lat: number;
  lng: number;
}
export interface CattleMarket {
  id: string;
  state: string;
  district: string;
  name: string;
  lat: number;
  lng: number;
  /** Weekday(s) the market trades, or null when the source doesn't record it. */
  operatingDay: string | null;
}
export type LivestockSpecies = "cattle" | "buffalo" | "sheep" | "goat" | "pig";
/** What the census layer shades by: animals, or animals per sq km. */
export type LivestockMeasure = "count" | "density";
/** One species' head count in a district, with its two breakdowns. */
export interface LivestockCounts {
  total: number;
  rural: number;
  urban: number;
  male: number;
  female: number;
}
/** A district's livestock census figures, from GET /geolens/livestock-census. */
export interface LivestockCensusDistrict {
  censusYear: number;
  lgdStateCode: string;
  stateName: string;
  /** LGD district code; matches the `id` of the district outlines. */
  lgdDistrictCode: string;
  districtName: string;
  /** Area the counts cover (not the drawn outline's); null when unknown. */
  areaSqKm: number | null;
  /** What to know about that area, e.g. that the density needs care. */
  areaNote: string | null;
  species: Partial<Record<LivestockSpecies, LivestockCounts>>;
}
/** District outlines (public/data/india-district-outlines.json). */
export type DistrictOutlines = FeatureCollection<
  Polygon | MultiPolygon,
  { id: number; name: string; stateId: number }
>;
/** What the Livestock census layer draws: the figures and the outlines. */
export interface LivestockCensusLayerData {
  districts: LivestockCensusDistrict[];
  outlines: DistrictOutlines | null;
}
export type OutbreakDisease = "AI" | "FMD";
export type OutbreakCategory = "all" | "domestic" | "wild";
/** The animal counts the map can show, as the source names them. */
export type OutbreakMetric =
  "cases" | "deaths" | "susceptible" | "killed_and_disposed_of" | "vaccinated";
/** One disease's figures in one state. Null or missing means not reported,
 *  which isn't 0. */
export interface OutbreakFigures {
  disease: OutbreakDisease;
  lgdStateCode: string;
  /** Outbreaks across all species; the source rarely splits them. */
  outbreaks: number | null;
  species: {
    animalCategory: string;
    species: string;
    figures: Partial<Record<OutbreakMetric, number>>;
  }[];
}
/** The figures of one year, from GET /geolens/disease-outbreaks. */
export interface DiseaseOutbreakYear extends OutbreakFigures {
  year: number;
}
/** The figures of several years added up. */
export interface DiseaseOutbreakState extends OutbreakFigures {
  firstYear: number;
  lastYear: number;
}
export interface BirdObservation {
  lat: number;
  lng: number;
  howMany?: number;
  comName: string;
  obsDt: string;
}
export interface Site {
  id?: string;
  name: string;
  state?: string;
  lat?: number;
  lng?: number;
  end: [number, number];
}
export interface Disease {
  id: string;
  name: string;
}
export interface SurveillanceCounts {
  totalSampleCount?: number;
  totalPositiveSampleCount?: number;
  totalNegativeSampleCount?: number;
  totalUnclearSampleCount?: number;
}
export interface SurveillanceSite extends SurveillanceCounts {
  lat: number;
  lng: number;
  siteName: string;
  farmType?: string;
  /** A positive site's counts for each disease it's positive for (none on a disease-free site). */
  diseases?: (SurveillanceCounts & { shortName: string })[];
}
/** Element in the app header (components/nav/header.tsx) that GeoLens renders its bar into. */
export const GEOLENS_HEADER_SLOT_ID = "geolens-header-slot";

/** Tabs in the GeoLens top bar. `null` means no tab picked yet (panel closed). */
export type GeoLensTab = "layers" | "compare" | "risk";

export const GEOLENS_TABS: { value: GeoLensTab; label: string }[] = [
  { value: "layers", label: "Layers" },
  { value: "compare", label: "Compare" },
  { value: "risk", label: "Risk Map" },
];

/** The Risk Map tab is hidden in production. */
export const isGeoLensTabShown = (tab: GeoLensTab) =>
  tab !== "risk" || env.APP_ENV !== "production";

export type BaseMapKey =
  "osm" | "satellite" | "topo" | "terrain" | "streets" | "blank";

/** Offered by GeoLens and the Population analysis map. */
export const BASE_MAPS: { value: BaseMapKey; label: string; hint: string }[] = [
  { value: "osm", label: "OpenStreetMap", hint: "Streets and places" },
  { value: "satellite", label: "Satellite", hint: "Aerial imagery" },
  { value: "topo", label: "Topographic", hint: "Terrain and contours" },
  { value: "terrain", label: "Terrain", hint: "Hills, heights and contours" },
  { value: "streets", label: "Streets (Light)", hint: "Pale, few details" },
  { value: "blank", label: "Blank (White)", hint: "Borders only, no map" },
];

export interface FlyTarget {
  lat: number;
  lng: number;
  zoom: number;
}

export interface CustomGeoJsonFeature {
  geometry?: {
    type: string;
    coordinates: unknown;
  };
  properties?: {
    name?: string;
    NAME?: string;
    osm_id?: string | number;
    code?: number;
    fclass?: string;
  };
}

export interface CustomGeoJson {
  features?: CustomGeoJsonFeature[];
}

export interface ViewportBounds {
  minLng: number;
  minLat: number;
  maxLng: number;
  maxLat: number;
}

export interface LeafletRefType {
  L: typeof Leaflet;
  MapContainer: React.ElementType;
  TileLayer: React.ElementType;
  ZoomControl: React.ElementType;
  GeoJSON: React.ElementType;
  Marker: React.ElementType;
  Circle: React.ElementType;
  CircleMarker: React.ElementType;
  Tooltip: React.ElementType;
  LayerGroup: React.ElementType;
  useMap: () => Leaflet.Map;
  useMapEvents: (handlers: {
    moveend: () => void;
    zoomend: () => void;
  }) => Leaflet.Map;
  MapClickHandler: React.ElementType;
  FlyToLocation: React.ElementType;
  HeatmapLayer: React.ElementType;
  LayerTracker: React.ElementType;
  MarkerClusterGroup: React.ElementType;
}
