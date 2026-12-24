"use client";

// The Population analysis map: a Leaflet street map built for this tab (not
// the Monitor map). A base map (OpenStreetMap by default), Dharini's official state borders on
// top, the sampled states' districts, and one marker per place:
//   solid dot    exact collection point (lab samples)
//   ring         district centre (exact place not known)
//   dashed ring  state centre (district not known)
// Loaded with next/dynamic and ssr: false, since Leaflet needs `window`.
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import { Fragment, useEffect, useMemo, useState } from "react";
import {
  GeoJSON,
  MapContainer,
  Marker,
  TileLayer,
  Tooltip,
  useMap,
} from "react-leaflet";
import type { BaseMapKey } from "@/src/app/(dashboard)/geolens/types";
import { OTHER_STATE_COLOR } from "./analysis-data";
import BaseMapPicker from "./base-map-picker";
import { areaKey } from "./district-panel";
import {
  boundsCentre,
  loadCentres,
  loadIndiaOutline,
  loadStateBoundary,
  type CentreLookup,
  type LatLng,
  type StateBoundary,
} from "./map-geo";
import type { PlacePrecision, PopulationSample } from "./types";

type BaseTiles = { url: string; attribution?: string };

// The same map sources as Geolens, bottom layer first. The credits are kept to
// one line, so they stay clear of the legend and the timeline.
const BASE_TILES: Record<BaseMapKey, BaseTiles[]> = {
  osm: [
    {
      url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    },
  ],
  satellite: [
    {
      url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      attribution:
        "&copy; Esri, Vantor, Earthstar Geographics, and the GIS User Community",
    },
  ],
  topo: [
    {
      url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}",
      attribution:
        "&copy; Esri, HERE, Garmin, USGS, OpenStreetMap contributors, and the GIS User Community",
    },
  ],
  terrain: [
    {
      url: "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors, <a href="http://viewfinderpanoramas.org">SRTM</a> | &copy; <a href="https://opentopomap.org">OpenTopoMap</a> (<a href="https://creativecommons.org/licenses/by-sa/3.0/">CC-BY-SA</a>)',
    },
  ],
  // The place names are a layer of their own, over the map
  streets: [
    {
      url: "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}",
      attribution:
        "&copy; Esri, HERE, Garmin, OpenStreetMap contributors, and the GIS User Community",
    },
    {
      url: "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
    },
  ],
  blank: [],
};

const INDIA_BOUNDS: [LatLng, LatLng] = [
  [6.5, 68.0],
  [35.7, 97.4],
];
// Above this many places, name labels would cover the map; the district
// panel and the marker tooltips still name every place.
const MAX_LABELS = 15;
const INK = "#11181C";

const PRECISION_TEXT: Record<PlacePrecision, string> = {
  gps: "Exact collection point",
  district: "District centre: exact place not known",
  state: "State centre: district not known",
};

type Group = {
  key: string;
  position: LatLng;
  precision: PlacePrecision;
  state: string;
  area: string;
  samples: PopulationSample[];
};

function markerHtml(
  precision: PlacePrecision,
  color: string,
  count: number,
  emphasis: { lit: boolean; dim: boolean },
) {
  const size = count > 1 ? 22 : precision === "state" ? 16 : 14;
  const filled = precision === "gps";
  const border = filled
    ? "2px solid #ffffff"
    : precision === "district"
      ? `3px solid ${color}`
      : `2.5px dashed ${color}`;
  const ring = emphasis.lit
    ? `0 0 0 2px ${INK}`
    : "0 0 0 1px rgba(17,24,28,0.25)";
  const text = count > 1 ? String(count) : "";
  return `
    <span style="position:relative;display:block;width:${size}px;height:${size}px;opacity:${emphasis.dim ? 0.35 : 1}">
      <span style="position:absolute;inset:0;box-sizing:border-box;border-radius:9999px;background:${filled ? color : "#ffffff"};border:${border};box-shadow:${ring};display:grid;place-items:center;font:600 10px/1 ui-monospace,monospace;color:${filled ? "#ffffff" : INK}">${text}</span>
    </span>`;
}

function labelHtml(text: string) {
  return `<span style="white-space:nowrap;font:600 11px/1.2 system-ui,sans-serif;color:${INK};text-shadow:0 0 3px #fff,0 0 3px #fff,0 0 3px #fff">${text}</span>`;
}

/** Keeps the map sized to its box (e.g. when its tab is shown again). */
function SizeWatcher() {
  const map = useMap();
  useEffect(() => {
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(map.getContainer());
    return () => observer.disconnect();
  }, [map]);
  return null;
}

/**
 * Flies to the given points whenever they change. While the screen is hidden
 * the map is 0x0, and Leaflet's flight maths then throws "Invalid LatLng
 * object: (NaN, NaN)", so the move waits until the map has a size again.
 */
function Camera({ points }: { points: LatLng[] | null }) {
  const map = useMap();
  const key = points ? JSON.stringify(points) : "";
  useEffect(() => {
    const target = points?.length
      ? L.latLngBounds(points)
      : L.latLngBounds(INDIA_BOUNDS);
    const fly = () => {
      const size = map.getSize();
      if (!size.x || !size.y) return;
      map.off("resize", fly);
      map.flyToBounds(target, { padding: [48, 48], maxZoom: 8, duration: 0.9 });
    };
    map.on("resize", fly);
    fly();
    return () => {
      map.off("resize", fly);
    };
    // `key` stands for `points`, which is a new array on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, key]);
  return null;
}

export default function PopulationMap({
  samples,
  carriers,
  counts,
  countLabel,
  colors,
  focus,
  highlight,
  zoomTo,
  onStateClick,
}: {
  /** Every sample of the analysis (drives which states load and the default view). */
  samples: PopulationSample[];
  /** Samples carrying the selection that are shown now. */
  carriers: PopulationSample[];
  counts: Map<string, number> | null;
  countLabel: string;
  colors: Map<string, string>;
  /** State the view is narrowed to; others are washed out. */
  focus: string | null;
  /** Area key hovered or picked in the district panel. */
  highlight: string | null;
  /** Area keys to fly to; null for the whole analysis. */
  zoomTo: string[] | null;
  onStateClick: (state: string) => void;
}) {
  const [baseMap, setBaseMap] = useState<BaseMapKey>("osm");
  const [outline, setOutline] = useState<FeatureCollection | null>(null);
  const [centres, setCentres] = useState<CentreLookup | null>(null);
  const [boundaries, setBoundaries] = useState<Map<string, StateBoundary>>(
    () => new Map(),
  );

  useEffect(() => {
    let live = true;
    loadIndiaOutline()
      .then((data) => live && setOutline(data))
      .catch(() => undefined);
    loadCentres()
      .then((data) => live && setCentres(data))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  const stateNames = useMemo(() => {
    const names = new Map<string, string>();
    for (const s of samples)
      if (s.place.stateLgd && s.place.stateName)
        names.set(s.place.stateLgd, s.place.stateName);
    return names;
  }, [samples]);
  const stateKey = [...stateNames.keys()].sort().join(",");

  useEffect(() => {
    let live = true;
    const wanted = stateKey ? stateKey.split(",") : [];
    Promise.all(wanted.map(loadStateBoundary)).then((loaded) => {
      if (!live) return;
      setBoundaries(
        new Map(
          loaded
            .filter((b): b is StateBoundary => !!b)
            .map((b) => [b.stateLgd, b]),
        ),
      );
    });
    return () => {
      live = false;
    };
  }, [stateKey]);

  const districtShape = (lgd: string, stateLgd: string | null) =>
    stateLgd
      ? boundaries
          .get(stateLgd)
          ?.districts.features.find((f) => f.properties.districtLgd === lgd)
      : undefined;

  const positionOf = (s: PopulationSample): LatLng | null => {
    const { place } = s;
    if (place.precision === "gps" && place.lat != null && place.lng != null)
      return [place.lat, place.lng];
    const stateCentre = (): LatLng | null => {
      if (!place.stateLgd) return null;
      const listed = centres?.states.get(place.stateLgd);
      if (listed) return listed;
      const shape = boundaries.get(place.stateLgd)?.outline.geometry;
      return shape ? boundsCentre(shape) : null;
    };
    if (place.precision === "district" && place.districtLgd) {
      const listed = centres?.districts.get(place.districtLgd);
      if (listed) return listed;
      const shape = districtShape(place.districtLgd, place.stateLgd);
      return (shape && boundsCentre(shape.geometry)) ?? stateCentre();
    }
    return stateCentre();
  };

  // Samples at the same point share one marker that shows how many there are.
  const groups = useMemo<Group[]>(() => {
    const byKey = new Map<string, Group>();
    for (const s of carriers) {
      const position = positionOf(s);
      const precision = s.place.precision;
      if (!position || !precision) continue;
      const key = `${precision}:${position[0].toFixed(5)},${position[1].toFixed(5)}`;
      const group = byKey.get(key) ?? {
        key,
        position,
        precision,
        state: s.place.stateName ?? "",
        area: areaKey(s),
        samples: [],
      };
      group.samples.push(s);
      byKey.set(key, group);
    }
    return [...byKey.values()];
    // positionOf reads centres and boundaries, listed instead.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [carriers, centres, boundaries]);

  // One name label per district (or "district unknown" state) with carriers.
  const labels = useMemo(() => {
    const byArea = new Map<
      string,
      { name: string; points: LatLng[]; samples: PopulationSample[] }
    >();
    for (const g of groups) {
      const first = g.samples[0];
      const entry = byArea.get(g.area) ?? {
        name:
          first.place.districtName ??
          `${first.place.stateName ?? "Unknown"} (district unknown)`,
        points: [],
        samples: [],
      };
      entry.points.push(g.position);
      entry.samples.push(...g.samples);
      byArea.set(g.area, entry);
    }
    if (byArea.size > MAX_LABELS) return [];
    return [...byArea].map(([key, entry]) => {
      const lat =
        entry.points.reduce((n, p) => n + p[0], 0) / entry.points.length;
      const lng =
        entry.points.reduce((n, p) => n + p[1], 0) / entry.points.length;
      const suffix = counts
        ? ` · ${entry.samples.reduce((n, s) => n + (counts.get(s.jobId) ?? 0), 0)}`
        : "";
      return {
        key,
        position: [lat, lng] as LatLng,
        text: `${entry.name}${suffix}`,
      };
    });
  }, [groups, counts]);

  const carrierAreas = useMemo(
    () => new Set(carriers.map(areaKey)),
    [carriers],
  );

  const cameraPoints = useMemo<LatLng[] | null>(() => {
    const pool = zoomTo
      ? samples.filter((s) => zoomTo.includes(areaKey(s)))
      : samples;
    const points = pool.map(positionOf).filter((p): p is LatLng => !!p);
    if (zoomTo) {
      for (const key of zoomTo) {
        if (!key.startsWith("d:")) continue;
        const lgd = key.slice(2);
        const owner = samples.find((s) => s.place.districtLgd === lgd);
        const shape = districtShape(lgd, owner?.place.stateLgd ?? null);
        if (shape) {
          const b = L.geoJSON(shape as Feature).getBounds();
          points.push([b.getSouth(), b.getWest()], [b.getNorth(), b.getEast()]);
        }
      }
    }
    return points.length ? points : null;
    // positionOf/districtShape read centres and boundaries, listed instead.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [samples, zoomTo, centres, boundaries]);

  const colorOf = (state: string) => colors.get(state) ?? OTHER_STATE_COLOR;

  // Grey borders disappear on aerial imagery.
  const onImagery = baseMap === "satellite";

  const stateStyle = (stateLgd: string) => {
    const name = stateNames.get(stateLgd) ?? "";
    const dimmed = !!focus && focus !== name;
    return {
      color: onImagery ? "#ffffff" : "#5b6470",
      weight: onImagery ? 2 : 1.4,
      fillColor: "#ffffff",
      // A white wash greys out the states outside the focus; elsewhere a
      // near-invisible fill keeps the whole state clickable.
      fillOpacity: dimmed ? 0.55 : 0.01,
    };
  };

  const districtStyle = (
    feature?: Feature<Geometry, { districtLgd: string; stateLgd: string }>,
  ) => {
    const key = `d:${feature?.properties.districtLgd}`;
    const name = stateNames.get(feature?.properties.stateLgd ?? "") ?? "";
    const lit = highlight === key;
    if (!carrierAreas.has(key))
      return {
        color: lit ? INK : "#c3c8cd",
        weight: lit ? 2.5 : onImagery ? 0.4 : 0.6,
        fill: false,
      };
    const color = colorOf(name);
    // Leaflet merges a new style into the old one, so the fill a district
    // lost while it had no carriers must be switched back on explicitly.
    return {
      color: lit ? INK : color,
      weight: lit ? 2.5 : 1,
      fill: true,
      fillColor: color,
      fillOpacity: 0.28,
    };
  };

  return (
    <div className="relative h-full w-full overflow-hidden rounded-lg border border-grey-20 bg-white">
      <MapContainer
        bounds={INDIA_BOUNDS}
        minZoom={4}
        maxZoom={13}
        scrollWheelZoom
        className="h-full w-full"
        style={{ background: "#f5f5f3" }}
      >
        {/* Keyed, so a new base map also replaces the credit line. */}
        {BASE_TILES[baseMap].map((tiles, i) => (
          <TileLayer key={tiles.url} zIndex={i + 1} {...tiles} />
        ))}
        {outline && (
          <GeoJSON
            data={outline}
            interactive={false}
            style={{
              color: onImagery ? "#ffffff" : "#8a9099",
              weight: 0.8,
              fill: false,
            }}
          />
        )}
        {[...boundaries.values()].map((b) => (
          <Fragment key={b.stateLgd}>
            <GeoJSON
              data={b.districts}
              interactive={false}
              style={(f) =>
                districtStyle(
                  f as Feature<
                    Geometry,
                    { districtLgd: string; stateLgd: string }
                  >,
                )
              }
            />
            <GeoJSON
              data={b.outline}
              style={() => stateStyle(b.stateLgd)}
              eventHandlers={{
                click: () => {
                  const name = stateNames.get(b.stateLgd);
                  if (name) onStateClick(name);
                },
              }}
            />
          </Fragment>
        ))}
        {labels.map((l) => (
          <Marker
            key={`label:${l.key}`}
            position={l.position}
            interactive={false}
            keyboard={false}
            icon={L.divIcon({
              className: "",
              html: labelHtml(l.text),
              iconSize: [0, 0],
              iconAnchor: [-14, 7],
            })}
          />
        ))}
        {groups.map((g) => {
          const color = colorOf(g.state);
          const icon = L.divIcon({
            className: "",
            html: markerHtml(g.precision, color, g.samples.length, {
              lit: highlight === g.area,
              dim: !!focus && focus !== g.state,
            }),
            iconSize: [22, 22],
            iconAnchor: [11, 11],
          });
          const first = g.samples[0];
          const placeText = [
            first.place.locality,
            first.place.districtName,
            first.place.stateName,
          ]
            .filter(Boolean)
            .join(", ");
          return (
            <Marker key={g.key} position={g.position} icon={icon}>
              <Tooltip direction="top" offset={[0, -10]}>
                <div className="min-w-40 text-xs">
                  <p className="font-semibold text-grey-90">
                    {g.samples.length === 1
                      ? first.label
                      : `${g.samples.length} samples`}
                  </p>
                  {g.samples.length > 1 &&
                    g.samples.slice(0, 6).map((s) => (
                      <p key={s.jobId} className="text-grey-70">
                        {s.label} · {s.collectionDate ?? "date unknown"}
                        {counts && ` · ${counts.get(s.jobId) ?? 0}`}
                      </p>
                    ))}
                  {g.samples.length > 6 && (
                    <p className="text-grey-70">
                      and {g.samples.length - 6} more
                    </p>
                  )}
                  <p className="text-grey-70">{placeText || "Place unknown"}</p>
                  {g.samples.length === 1 && (
                    <p className="text-grey-70">
                      {first.collectionDate ?? "date unknown"}
                      {counts &&
                        ` · ${counts.get(first.jobId) ?? 0} of ${countLabel}`}
                    </p>
                  )}
                  <p className="text-grey-60">{PRECISION_TEXT[g.precision]}</p>
                  {g.samples.some((s) => s.place.approximate) && (
                    <p className="text-grey-60">
                      Place matched approximately from the NCBI record
                    </p>
                  )}
                </div>
              </Tooltip>
            </Marker>
          );
        })}
        <Camera points={cameraPoints} />
        <SizeWatcher />
      </MapContainer>

      <BaseMapPicker value={baseMap} onChange={setBaseMap} />

      <div className="pointer-events-none absolute bottom-6 left-2 z-[1000] rounded-md border border-grey-20 bg-white/95 px-2.5 py-2 text-[11px] text-grey-80 shadow-sm">
        <p className="mb-1 font-semibold text-grey-90">Sample position</p>
        {(["gps", "district", "state"] as PlacePrecision[]).map((p) => (
          <div key={p} className="flex items-center gap-2 py-0.5">
            <span
              className="h-3 w-3 rounded-full"
              style={
                p === "gps"
                  ? { background: "#5b6470", boxShadow: "0 0 0 1px #5b6470" }
                  : {
                      border: `2px ${p === "state" ? "dashed" : "solid"} #5b6470`,
                      background: "#fff",
                    }
              }
            />
            {p === "gps"
              ? "Exact site"
              : p === "district"
                ? "District centre"
                : "State centre"}
          </div>
        ))}
      </div>
    </div>
  );
}
