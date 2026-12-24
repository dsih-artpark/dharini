import { Activity, Crosshair, Map as MapIcon } from "lucide-react";
import {
  BASE_MAPS,
  type DiseaseOutbreakState,
  type BaseMapKey,
  type LivestockMeasure,
  type LivestockSpecies,
  type OutbreakDisease,
} from "@/src/app/(dashboard)/geolens/types";
import {
  LIVESTOCK_MEASURES,
  LIVESTOCK_SPECIES,
} from "../census/livestockCensus";
import {
  ALL_SPECIES,
  defaultOutbreakSelection,
  keepReportedFilters,
  OUTBREAK_DISEASES,
  outbreakCategoryOptions,
  outbreakMetricOptions,
  outbreakSpeciesLabel,
  outbreakSpeciesOptions,
  type OutbreakSelection,
} from "../outbreak/diseaseOutbreaks";
import { LayerRow, Segmented, SelectField, Step, Switch } from "./controls";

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
  showOutbreakLayer: boolean;
  setShowOutbreakLayer: (value: boolean) => void;
  isOutbreakLoading: boolean;
  /** Figures per state; null until loaded. */
  outbreakStates: DiseaseOutbreakState[] | null;
  outbreakSelection: OutbreakSelection;
  setOutbreakSelection: (value: OutbreakSelection) => void;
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
    showOutbreakLayer,
    setShowOutbreakLayer,
    isOutbreakLoading,
    outbreakStates,
    outbreakSelection,
    setOutbreakSelection,
  } = props;

  // Each disease has its own metrics and species, so changing tab clears the
  // filters
  const pickDisease = (disease: OutbreakDisease) =>
    setOutbreakSelection(defaultOutbreakSelection(disease));
  const pickOutbreakFilter = (picked: Partial<OutbreakSelection>) =>
    setOutbreakSelection(
      keepReportedFilters(outbreakStates ?? [], {
        ...outbreakSelection,
        ...picked,
      }),
    );

  return (
    <>
      <Step title="Base maps">
        <div className="flex flex-col gap-1">
          <SelectField
            id="geolens-base-map"
            label="Base map"
            hideLabel
            value={baseMap}
            options={BASE_MAPS}
            onChange={onBaseMapChange}
          />
          <p className="text-[11px] text-grey-60">
            {BASE_MAPS.find((b) => b.value === baseMap)?.hint}
          </p>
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
              <SelectField
                id="geolens-census-species"
                label="Species"
                value={livestockSpecies}
                options={LIVESTOCK_SPECIES}
                onChange={setLivestockSpecies}
              />
            </div>
          )}
        </LayerRow>
        <LayerRow
          icon={<Activity size={15} />}
          title="Outbreak"
          hint="Reported figures per state, by year"
          loading={isOutbreakLoading}
          control={
            <Switch
              label="Outbreak"
              checked={showOutbreakLayer}
              onChange={setShowOutbreakLayer}
            />
          }
        >
          {showOutbreakLayer && (
            <div className="flex flex-col gap-2">
              <Segmented
                label="Disease"
                value={outbreakSelection.disease}
                options={OUTBREAK_DISEASES}
                onChange={pickDisease}
              />
              {outbreakStates?.length === 0 && (
                <p className="text-xs text-grey-60">
                  No outbreak data could be loaded.
                </p>
              )}
              <div className="flex flex-col gap-1">
                <SelectField
                  id="geolens-outbreak-metric"
                  label="Metric"
                  value={outbreakSelection.metric}
                  options={outbreakMetricOptions(
                    outbreakStates ?? [],
                    outbreakSelection.disease,
                  )}
                  onChange={(metric) => pickOutbreakFilter({ metric })}
                />
              </div>
              <div className="flex flex-col gap-1">
                <SelectField
                  id="geolens-outbreak-category"
                  label="Category"
                  value={outbreakSelection.category}
                  options={outbreakCategoryOptions(
                    outbreakStates ?? [],
                    outbreakSelection,
                  )}
                  onChange={(category) => pickOutbreakFilter({ category })}
                />
              </div>
              <div className="flex flex-col gap-1">
                <SelectField
                  id="geolens-outbreak-species"
                  label="Species"
                  value={outbreakSelection.species}
                  options={[
                    ALL_SPECIES,
                    ...outbreakSpeciesOptions(
                      outbreakStates ?? [],
                      outbreakSelection,
                    ),
                  ].map((s) => ({ value: s, label: outbreakSpeciesLabel(s) }))}
                  onChange={(species) => pickOutbreakFilter({ species })}
                />
              </div>
            </div>
          )}
        </LayerRow>
      </Step>
    </>
  );
}
