"use client";

// Sequencing → Population analysis. Pick finished runs (VCFs), press Run,
// and see where mutations are found: Impact and Gene filters, a mutation
// picker, cards, and a map with a district list and the year/month bar
// used on the Geolens map.
// The dashboard part is ported from the lsdv-snp-explorer (routes/index.tsx);
// its data now comes from the selected runs instead of a fixed file.
//
// The selected runs are kept in the page link (?runs=…), so a reload or a
// shared link reopens the same analysis. Nothing is saved. Switching
// workspace clears the selection.
import dynamic from "next/dynamic";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAtomValue } from "jotai";
import { ChevronDown, Dna, MapPinned, Play, RefreshCw } from "lucide-react";
import { currentWorkspaceAtom } from "@/src/store/currentWorkspaceAtom";
import {
  getPopulationRunsApi,
  runPopulationAnalysisApi,
} from "@/src/app/(dashboard)/sequencing/loader";
import MapPeriodFilter, {
  getMapMonthBounds,
  type DateRange,
  type PeriodSelection,
} from "@/src/components/monitor/diseases/map-period-filter";
import {
  ALL_MUTATIONS,
  ANY,
  NO_FILTERS,
  changeFilter,
  describeFilters,
  firstMutationKey,
  mutationLabel,
  mutationsFor,
  optionsFor,
  prettyEffect,
  selectionCounts,
  stateColorMap,
  typeName,
  type Field,
  type Filters,
} from "./analysis-data";
import DistrictPanel, { areaKey } from "./district-panel";
import VcfPicker, { pipelineName } from "./vcf-picker";
import type { PopulationAnalysisResult, PopulationRun } from "./types";

const PopulationMap = dynamic(() => import("./population-map"), {
  ssr: false,
  loading: () => (
    <div className="grid h-full w-full place-items-center rounded-lg border border-grey-20 bg-grey-10 text-sm text-grey-70">
      Loading map…
    </div>
  ),
});

const FOCUS_RING =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-40 focus-visible:ring-offset-1";
// The browser's own arrow sits against the edge; drawn instead (SelectArrow)
// to match Dharini's Select: a blue chevron 12px in from the right.
const SELECT_CLASS =
  "h-11 w-full min-w-0 appearance-none rounded-lg border border-grey-20 bg-white pl-3 pr-10 text-sm text-grey-90 disabled:cursor-not-allowed disabled:bg-grey-10 disabled:text-grey-60";

function SelectArrow({ disabled }: { disabled: boolean }) {
  return (
    <ChevronDown
      size={18}
      strokeWidth={2.5}
      aria-hidden="true"
      className={`pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 ${
        disabled ? "text-grey-50" : "text-blue-40"
      }`}
    />
  );
}

const FILTER_MENUS: { field: Field; title: string; all: string }[] = [
  { field: "impact", title: "Impact", all: "All impacts" },
  { field: "gene", title: "Gene", all: "All genes" },
];

const RUNS_PARAM = "runs";

// No year picked: every sample, including those without a collection date.
const OVERALL_PERIOD: PeriodSelection = { year: null, month: null };

// Samples collected in the picked year, or month of it, as on the Geolens
// map: only that period, not everything before it. Playback adds up instead:
// every year so far, or the months so far of the picked year. Samples without
// a collection date show only when no year is picked.
function inPeriod<T extends { collectionDate: string | null }>(
  samples: T[],
  { year, month, cumulative }: PeriodSelection,
): T[] {
  if (year === null) return samples;
  if (cumulative) {
    // Dates are YYYY-MM-DD, so they compare in order as text.
    const from = month === null ? "" : `${year}-01`;
    const to = `${year}-${String(month ?? 12).padStart(2, "0")}`;
    return samples.filter(({ collectionDate }) => {
      const yearMonth = collectionDate?.slice(0, 7);
      return !!yearMonth && yearMonth >= from && yearMonth <= to;
    });
  }
  const prefix =
    month === null ? `${year}-` : `${year}-${String(month).padStart(2, "0")}-`;
  return samples.filter((s) => !!s.collectionDate?.startsWith(prefix));
}

function Panel({
  icon: Icon,
  title,
  children,
}: {
  icon: typeof Dna;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="min-w-0 rounded-xl border border-grey-20 bg-white p-5 shadow-[0px_1px_2px_0px_rgba(16,24,40,0.05)]">
      <h2 className="mb-4 flex items-center gap-2 text-base font-semibold text-grey-90">
        <span className="grid h-7 w-7 place-items-center rounded-md bg-teal-10 text-teal-30">
          <Icon className="h-4 w-4" />
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}

const sameIds = (a: string[], b: string[]) =>
  a.length === b.length && a.every((id) => b.includes(id));

export default function PopulationAnalysis({ active }: { active: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const currentWorkspace = useAtomValue(currentWorkspaceAtom);
  const workspaceId = currentWorkspace?.id;

  // ---- Runs to pick from ---------------------------------------------------
  const [runs, setRuns] = useState<PopulationRun[]>([]);
  const [runsLoading, setRunsLoading] = useState(true);
  const [runsError, setRunsError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>(() =>
    (searchParams.get(RUNS_PARAM) ?? "").split(",").filter(Boolean),
  );

  const [result, setResult] = useState<PopulationAnalysisResult | null>(null);
  const [resultIds, setResultIds] = useState<string[]>([]);
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);

  const setRunsParam = useCallback(
    (ids: string[]) => {
      const params = new URLSearchParams(window.location.search);
      if (ids.length) params.set(RUNS_PARAM, ids.join(","));
      else params.delete(RUNS_PARAM);
      const query = params.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, {
        scroll: false,
      });
    },
    [pathname, router],
  );

  // Only the latest request may update the page: an answer that arrives after
  // a workspace switch, or after a newer request, is dropped.
  const runSeq = useRef(0);
  const loadSeq = useRef(0);

  const runAnalysis = useCallback(
    async (ids: string[]) => {
      if (ids.length < 2) return;
      const seq = ++runSeq.current;
      setRunning(true);
      setRunError(null);
      try {
        const res = await runPopulationAnalysisApi({
          jobIds: ids,
          workspaceId,
        });
        if (seq !== runSeq.current) return;
        setResult(res.data ?? null);
        setResultIds(ids);
        setRunsParam(ids);
      } catch (error) {
        if (seq !== runSeq.current) return;
        setRunError(
          error instanceof Error
            ? error.message
            : "Failed to run the analysis.",
        );
      } finally {
        if (seq === runSeq.current) setRunning(false);
      }
    },
    [workspaceId, setRunsParam],
  );

  // Runs named in the page link are compared as soon as the list says which
  // of them still exist here.
  const linkIds = useRef<string[] | null>(
    selected.length >= 2 ? selected : null,
  );

  const loadRuns = useCallback(async () => {
    const seq = ++loadSeq.current;
    setRunsLoading(true);
    setRunsError(null);
    try {
      const res = await getPopulationRunsApi({ workspaceId });
      if (seq !== loadSeq.current) return;
      const list = res.data ?? [];
      const known = new Set(list.map((r) => r.jobId));
      setRuns(list);
      setSelected((current) => current.filter((id) => known.has(id)));
      const fromLink = linkIds.current;
      linkIds.current = null;
      const kept = fromLink?.filter((id) => known.has(id)) ?? [];
      if (kept.length >= 2) void runAnalysis(kept);
    } catch (error) {
      if (seq !== loadSeq.current) return;
      setRunsError(
        error instanceof Error ? error.message : "Failed to load VCFs.",
      );
    } finally {
      if (seq === loadSeq.current) setRunsLoading(false);
    }
  }, [workspaceId, runAnalysis]);

  useEffect(() => {
    void loadRuns();
  }, [loadRuns]);

  // Switching workspace starts over: the old selection belongs to another
  // one. The stored workspace arriving after the first render (it is read
  // from localStorage) is not a switch, so a shared link keeps its runs.
  const lastWorkspace = useRef(workspaceId);
  useEffect(() => {
    const previous = lastWorkspace.current;
    lastWorkspace.current = workspaceId;
    if (previous === undefined || previous === workspaceId) return;
    runSeq.current++;
    linkIds.current = null;
    setRunning(false);
    setSelected([]);
    setResult(null);
    setResultIds([]);
    setRunError(null);
    setRunsParam([]);
  }, [workspaceId, setRunsParam]);

  // This screen stays mounted while the Overview is open, but going back
  // there drops this screen's page link (and its runs) from the history. When
  // it is shown again, put the compared runs back so a reload keeps them.
  const wasActive = useRef(active);
  useEffect(() => {
    if (active && !wasActive.current) setRunsParam(resultIds);
    wasActive.current = active;
  }, [active, resultIds, setRunsParam]);

  // ---- Filters → mutation (ported) -----------------------------------------
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [key, setKey] = useState<string>(ALL_MUTATIONS);
  const [hoverArea, setHoverArea] = useState<string | null>(null);
  const [pickArea, setPickArea] = useState<string | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const [period, setPeriod] = useState<PeriodSelection>(OVERALL_PERIOD);

  // A new result starts from "All" filters and the most common mutation that
  // varies between samples.
  useEffect(() => {
    setFilters(NO_FILTERS);
    setKey(
      result
        ? firstMutationKey(mutationsFor(result, NO_FILTERS))
        : ALL_MUTATIONS,
    );
    setFocus(null);
    setPickArea(null);
    setHoverArea(null);
    setPeriod(OVERALL_PERIOD);
  }, [result]);

  const menus = useMemo(
    () =>
      FILTER_MENUS.map((m) => ({
        ...m,
        options: result ? optionsFor(result, m.field, filters) : [],
        allCount: result
          ? m.field === "gene"
            ? optionsFor(result, m.field, filters).length
            : mutationsFor(result, { ...filters, [m.field]: ANY }).length
          : 0,
      })),
    [result, filters],
  );
  const options = useMemo(
    () => (result ? mutationsFor(result, filters) : []),
    [result, filters],
  );
  const allMode = key === ALL_MUTATIONS;
  const mutation = allMode
    ? null
    : (result?.mutations.find((m) => m.key === key) ?? null);
  const counts = useMemo(
    () => (result && allMode ? selectionCounts(result, filters) : null),
    [result, allMode, filters],
  );
  const scope = describeFilters(filters);
  const colors = useMemo(() => stateColorMap(result?.samples ?? []), [result]);

  const hits = useMemo(() => {
    if (!result) return [];
    if (counts)
      return result.samples.filter((s) => (counts.get(s.jobId) ?? 0) > 0);
    if (!mutation) return [];
    const carriers = new Set(mutation.carriers);
    return result.samples.filter((s) => carriers.has(s.jobId));
  }, [result, counts, mutation]);

  // ---- State focus and collection period ----------------------------------
  const stateHits = focus
    ? hits.filter((h) => h.place.stateName === focus)
    : hits;
  const focusAreas = focus ? [...new Set(stateHits.map(areaKey))] : [];
  const zoomTo = pickArea ? [pickArea] : focusAreas.length ? focusAreas : null;

  // The year/month bar of the Geolens and Monitor maps. One year button per
  // year with a collected sample; in the first and last of those years, the
  // months outside the collection dates can't be picked.
  const datedRange = useMemo<DateRange | null>(() => {
    const dates = (result?.samples ?? [])
      .map((s) => s.collectionDate)
      .filter((d): d is string => !!d)
      .sort();
    return dates.length
      ? { startDate: dates[0], endDate: dates[dates.length - 1] }
      : null;
  }, [result]);
  const periodYears = useMemo(
    () =>
      [
        ...new Set(
          (result?.samples ?? []).flatMap((s) =>
            s.collectionDate ? [Number(s.collectionDate.slice(0, 4))] : [],
          ),
        ),
      ].sort((a, b) => a - b),
    [result],
  );
  const periodMonths = getMapMonthBounds(datedRange, period.year);
  const carriersNow = inPeriod(hits, period);
  const focusCount = carriersNow.filter(
    (h) => h.place.stateName === focus,
  ).length;

  const toggleState = (state: string | null) => {
    setPickArea(null);
    setFocus((current) => (state === null || current === state ? null : state));
  };

  // Changing a filter resets any other filter left with no mutations, then
  // jumps to the most common varying mutation (or to "All" when one gene is
  // chosen: a gene-centred view).
  const chooseFilter = (field: Field, value: string) => {
    if (!result) return;
    const next = changeFilter(result, filters, field, value);
    setFilters(next);
    setKey(
      next.gene !== ANY
        ? ALL_MUTATIONS
        : firstMutationKey(mutationsFor(result, next)),
    );
  };
  const filterName = (field: Field) =>
    filters[field] === ANY
      ? FILTER_MENUS.find((m) => m.field === field)!.all
      : filters[field];

  const sampleCount = result?.samples.length ?? 0;
  const cards: [string, string | number][] = !result
    ? []
    : allMode
      ? [
          ["Impact", filterName("impact")],
          ["Gene", filterName("gene")],
          ["Mutations", options.length],
        ]
      : mutation
        ? [
            ["Position", mutation.pos],
            ["Change", `${mutation.ref}→${mutation.alt}`],
            ["Gene", mutation.gene || "—"],
            ["Protein", mutation.protein || "—"],
            ["Type", typeName(mutation.type)],
            ["Effect", mutation.effects.map(prettyEffect).join(" + ") || "—"],
            ["Impact", mutation.impact || "—"],
            [
              "Samples",
              `${mutation.count} of ${sampleCount} (${Math.round(mutation.freq * 100)}%)`,
            ],
          ]
        : [];

  // ---- Summary of the run ----------------------------------------------------
  const summary = useMemo(() => {
    if (!result) return null;
    const samples = result.samples;
    return {
      states: new Set(samples.map((s) => s.place.stateName).filter(Boolean))
        .size,
      undated: samples.filter((s) => !s.collectionDate).length,
      stateCentre: samples.filter((s) => s.place.precision === "state").length,
      approximate: samples.filter((s) => s.place.approximate).length,
    };
  }, [result]);

  const changed = !sameIds(selected, resultIds);
  const canRun = selected.length >= 2 && !running && (!result || changed);

  return (
    <div className="min-h-screen bg-grey-0">
      <section className="border-b border-grey-20 bg-grey-0 px-8 py-7">
        <div className="flex items-center gap-4">
          <MapPinned className="h-7 w-7 text-teal-30" aria-hidden="true" />
          <div>
            <h1 className="text-[28px] font-semibold leading-9 text-grey-90">
              Population analysis
            </h1>
            <p className="text-base text-grey-70">
              Compare finished runs and see where each mutation is found.
            </p>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <VcfPicker
            runs={runs}
            loading={runsLoading}
            error={runsError}
            selected={selected}
            onChange={setSelected}
            onRetry={() => void loadRuns()}
          />
          <button
            type="button"
            disabled={!canRun}
            onClick={() => void runAnalysis(selected)}
            className={`inline-flex h-11 items-center gap-2 rounded-lg bg-blue-40 px-5 text-base font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40 ${FOCUS_RING}`}
          >
            {result ? (
              <RefreshCw
                className={`h-4 w-4 ${running ? "animate-spin" : ""}`}
              />
            ) : (
              <Play className="h-4 w-4" />
            )}
            {running ? "Running…" : result ? "Update" : "Run"}
          </button>
          {selected.length < 2 && (
            <span className="text-sm text-grey-70">
              Select at least 2 VCFs from one pipeline.
            </span>
          )}
          {result && changed && selected.length >= 2 && !running && (
            <span className="text-sm text-grey-70">
              Selection changed: press Update to compare it.
            </span>
          )}
        </div>
        {runError && (
          <p role="alert" className="mt-3 text-sm font-medium text-red-30">
            {runError}
          </p>
        )}
        {result && summary && (
          <div className="mt-4 space-y-0.5 text-sm">
            <p className="font-semibold text-grey-90">
              {sampleCount} samples · {result.mutations.length} mutations ·{" "}
              {summary.states} state{summary.states === 1 ? "" : "s"} ·{" "}
              {pipelineName(result.pipelineId)}
            </p>
            {(summary.undated > 0 ||
              summary.stateCentre > 0 ||
              summary.approximate > 0) && (
              <p className="text-grey-70">
                {[
                  summary.undated > 0 &&
                    `${summary.undated} without date (shown only when no year is picked)`,
                  summary.stateCentre > 0 &&
                    `${summary.stateCentre} at state centre`,
                  summary.approximate > 0 &&
                    `${summary.approximate} approximate place${summary.approximate === 1 ? "" : "s"}`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            )}
          </div>
        )}
      </section>

      <main className="space-y-4 px-8 py-6">
        {/* Filters on a 4-column grid: Impact and Gene one column each, Mutation two. */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {menus.map((m) => (
            <label key={m.field} className="flex min-w-0 flex-col gap-1">
              <span className="text-xs font-semibold uppercase tracking-wider text-grey-70">
                {m.title}
              </span>
              <span className="relative">
                <select
                  value={filters[m.field]}
                  disabled={!result}
                  onChange={(e) => chooseFilter(m.field, e.target.value)}
                  className={SELECT_CLASS}
                >
                  <option value={ANY}>
                    {m.all}
                    {result ? ` (${m.allCount})` : ""}
                  </option>
                  {m.options.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.value} ({o.count})
                    </option>
                  ))}
                </select>
                <SelectArrow disabled={!result} />
              </span>
            </label>
          ))}
          <label className="flex min-w-0 flex-col gap-1 sm:col-span-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-grey-70">
              Mutation
            </span>
            <span className="relative">
              <select
                value={key}
                disabled={!result}
                onChange={(e) => setKey(e.target.value)}
                className={SELECT_CLASS}
              >
                <option value={ALL_MUTATIONS}>
                  All {scope}
                  {result ? ` (${options.length})` : ""}
                </option>
                {/* Mutations that vary between samples first (most common first), then those in every sample. */}
                {[
                  ...options.filter((m) => m.class !== "core"),
                  ...options.filter((m) => m.class === "core"),
                ].map((m) => (
                  <option key={m.key} value={m.key}>
                    {mutationLabel(m)}
                  </option>
                ))}
              </select>
              <SelectArrow disabled={!result} />
            </span>
          </label>
        </div>

        <Panel
          icon={Dna}
          title={allMode ? `All ${scope}` : "Selected mutation"}
        >
          {!result ? (
            <p className="text-sm text-grey-70">
              Run an analysis to see mutation details.
            </p>
          ) : cards.length ? (
            <dl
              className={`grid grid-cols-2 gap-3 text-sm ${allMode ? "sm:grid-cols-3" : "sm:grid-cols-4"}`}
            >
              {cards.map(([k, v]) => (
                <div
                  key={k}
                  className="min-w-0 rounded-lg bg-grey-10 px-3 py-2"
                >
                  <dt className="text-[11px] font-semibold uppercase text-grey-70">
                    {k}
                  </dt>
                  <dd className="break-words font-mono text-lg font-semibold leading-snug text-grey-90">
                    {v}
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-sm text-grey-70">No {scope}. Change a filter.</p>
          )}
        </Panel>

        <Panel icon={MapPinned} title="Geographic distribution">
          <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-grey-70">
            {focus ? (
              <>
                <span>
                  Showing <b className="text-grey-90">{focus}</b> only (
                  {focusCount} of {carriersNow.length} samples)
                </span>
                <button
                  type="button"
                  onClick={() => toggleState(null)}
                  className={`rounded-md border border-grey-20 px-2 py-0.5 font-semibold text-grey-90 hover:bg-grey-10 ${FOCUS_RING}`}
                >
                  Show all states ✕
                </button>
              </>
            ) : result ? (
              <span>Click a state with samples to show only that state</span>
            ) : null}
          </div>
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_250px]">
            <div className="relative h-[min(65vh,600px)] min-h-[340px] w-full">
              <PopulationMap
                samples={result?.samples ?? []}
                carriers={carriersNow}
                counts={counts}
                countLabel={scope}
                colors={colors}
                focus={focus}
                highlight={hoverArea ?? pickArea}
                zoomTo={zoomTo}
                onStateClick={(state) => toggleState(state)}
              />
              {!result && (
                <div className="absolute inset-0 z-[1000] grid place-items-center rounded-lg bg-white/60 p-6 text-center">
                  <p className="max-w-sm rounded-lg bg-white px-4 py-3 text-sm font-medium text-grey-80 shadow-sm">
                    {running
                      ? "Running the analysis…"
                      : "Select at least 2 VCFs and press Run to see where mutations are found."}
                  </p>
                </div>
              )}
              {result && periodYears.length > 0 && (
                // As on the Geolens map: a compact bar over the bottom of
                // the map, level with the legend.
                <div className="pointer-events-none absolute inset-x-0 bottom-6 z-[1000] flex justify-center px-3">
                  <MapPeriodFilter
                    compact
                    playYears
                    value={period}
                    years={periodYears}
                    months={periodMonths}
                    onChange={setPeriod}
                    className="pointer-events-auto"
                  />
                </div>
              )}
            </div>
            <DistrictPanel
              samples={carriersNow}
              counts={counts}
              colors={colors}
              focus={focus}
              selected={pickArea}
              onSelect={(area) => setPickArea(area)}
              onHover={setHoverArea}
              className="max-h-80 lg:h-[min(65vh,600px)] lg:max-h-none"
            />
          </div>
        </Panel>
      </main>
    </div>
  );
}
