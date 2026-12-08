import { Check, ChevronDown, Crosshair, Map as MapIcon } from "lucide-react";
import {
  BASE_MAPS,
  type BaseMapKey,
  type LivestockMeasure,
  type LivestockSpecies,
} from "@/src/app/(dashboard)/geolens/types";
import {
  LIVESTOCK_MEASURES,
  LIVESTOCK_SPECIES,
} from "../census/livestockCensus";
import { LayerRow, Segmented, Step, Switch } from "./controls";

// Two-tone swatch per base map so the options are recognisable at a glance.
const SWATCH: Record<BaseMapKey, [string, string]> = {
  osm: ["#F2EFE9", "#AAD3DF"],
  satellite: ["#4B5A35", "#1B3550"],
  topo: ["#EDEFDF", "#A9C9E2"],
};

interface LayersTabProps {
  baseMap: BaseMapKey;
  onBaseMapChange: (value: BaseMapKey) => void;
  showSurveillanceSites: boolean;
  setShowSurveillanceSites: (value: boolean) => void;
  surveillanceSiteCount: number;
  showPoultryLayer: boolean;
  setShowPoultryLayer: (value: boolean) => void;
  poultryCount?: number;
  isPoultryLoading: boolean;
  showCattleMarketLayer: boolean;
  setShowCattleMarketLayer: (value: boolean) => void;
  cattleMarketCount?: number;
  isCattleMarketLoading: boolean;
  showLivestockCensusLayer: boolean;
  setShowLivestockCensusLayer: (value: boolean) => void;
  isLivestockCensusLoading: boolean;
  livestockSpecies: LivestockSpecies;
  setLivestockSpecies: (value: LivestockSpecies) => void;
  /** District areas are loaded, so the layer can also shade by density. */
  hasLivestockDensity: boolean;
  livestockMeasure: LivestockMeasure;
  setLivestockMeasure: (value: LivestockMeasure) => void;
}

export function LayersTab(props: LayersTabProps) {
  const {
    baseMap,
    onBaseMapChange,
    showSurveillanceSites,
    setShowSurveillanceSites,
    surveillanceSiteCount,
    showPoultryLayer,
    setShowPoultryLayer,
    poultryCount,
    isPoultryLoading,
    showCattleMarketLayer,
    setShowCattleMarketLayer,
    cattleMarketCount,
    isCattleMarketLoading,
    showLivestockCensusLayer,
    setShowLivestockCensusLayer,
    isLivestockCensusLoading,
    livestockSpecies,
    setLivestockSpecies,
    hasLivestockDensity,
    livestockMeasure,
    setLivestockMeasure,
  } = props;

  return (
    <>
      <Step title="Base maps">
        <div
          role="radiogroup"
          aria-label="Base map"
          className="flex flex-col gap-2"
        >
          {BASE_MAPS.map((b) => {
            const active = b.value === baseMap;
            const [land, water] = SWATCH[b.value];
            return (
              <button
                key={b.value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onBaseMapChange(b.value)}
                className={`grid grid-cols-[44px_minmax(0,1fr)_16px] items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-colors ${
                  active
                    ? "border-blue-40 bg-blue-10"
                    : "border-grey-20 bg-white hover:bg-grey-10"
                }`}
              >
                <span
                  aria-hidden="true"
                  className="h-7 w-11 rounded-md border border-grey-20"
                  style={{
                    background: `linear-gradient(135deg, ${land} 0 55%, ${water} 55% 100%)`,
                  }}
                />
                <span className="min-w-0 text-[13px] font-semibold text-grey-80">
                  {b.label}
                  <span className="block text-[11px] font-normal text-grey-60">
                    {b.hint}
                  </span>
                </span>
                {active && (
                  <span className="flex h-4 w-4 items-center justify-center rounded-full bg-blue-40 text-white">
                    <Check size={11} strokeWidth={3} />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </Step>

      <Step title="Surveillance">
        <LayerRow
          icon={<Crosshair size={15} />}
          title="Surveillance sites"
          count={surveillanceSiteCount}
          hint="Red core positive, yellow negative, size by samples"
          control={
            <Switch
              label="Surveillance sites"
              checked={showSurveillanceSites}
              onChange={setShowSurveillanceSites}
            />
          }
        />
      </Step>

      <Step title="Ecological context">
        <LayerRow
          icon={<span aria-hidden="true">🐔</span>}
          title="Poultry farms"
          count={poultryCount}
          hint="All registered farms"
          loading={isPoultryLoading}
          control={
            <Switch
              label="Poultry farms"
              checked={showPoultryLayer}
              onChange={setShowPoultryLayer}
            />
          }
        />
        <LayerRow
          icon={<span aria-hidden="true">🐄</span>}
          title="Cattle markets"
          count={cattleMarketCount}
          hint="With operating day"
          loading={isCattleMarketLoading}
          control={
            <Switch
              label="Cattle markets"
              checked={showCattleMarketLayer}
              onChange={setShowCattleMarketLayer}
            />
          }
        />
        <LayerRow
          icon={<MapIcon size={15} />}
          title="Livestock census (2019)"
          hint={
            livestockMeasure === "density"
              ? "Animals per km² in each district"
              : "Head count per district"
          }
          loading={isLivestockCensusLoading}
          control={
            <Switch
              label="Livestock census"
              checked={showLivestockCensusLayer}
              onChange={setShowLivestockCensusLayer}
            />
          }
        >
          {showLivestockCensusLayer && (
            <div className="flex flex-col gap-1">
              {hasLivestockDensity && (
                <div className="mb-1">
                  <Segmented
                    label="Shade districts by"
                    value={livestockMeasure}
                    options={LIVESTOCK_MEASURES}
                    onChange={setLivestockMeasure}
                  />
                </div>
              )}
              <label
                htmlFor="geolens-census-species"
                className="text-xs text-grey-60"
              >
                Species
              </label>
              {/* Our own chevron: the browser's sits flush against the border */}
              <div className="relative">
                <select
                  id="geolens-census-species"
                  value={livestockSpecies}
                  onChange={(e) =>
                    setLivestockSpecies(e.target.value as LivestockSpecies)
                  }
                  className="h-9 w-full min-w-0 appearance-none rounded-lg border border-grey-30 bg-white pl-2.5 pr-8 text-[13px] text-grey-80"
                >
                  {LIVESTOCK_SPECIES.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  size={14}
                  aria-hidden="true"
                  className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-grey-60"
                />
              </div>
            </div>
          )}
        </LayerRow>
      </Step>
    </>
  );
}
