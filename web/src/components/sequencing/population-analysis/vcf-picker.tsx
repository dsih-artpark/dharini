"use client";

// "Select VCFs" for the population analysis: finished runs only (one per
// sample), searchable, with a pipeline filter. A run that can't be compared
// stays in the list, greyed out with the reason. Two reasons depend on what
// is already ticked: another pipeline (only runs of one pipeline compare)
// and the same sample twice.
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Search, X } from "lucide-react";
import type { PopulationRun, RunBlockedReason } from "./types";

const FOCUS_RING =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-40 focus-visible:ring-offset-1";

const BLOCKED_TEXT: Record<RunBlockedReason, string> = {
  variants_cut_off: "Variant list was cut off",
  variants_not_received: "No variant list received",
  details_missing: "Details missing (New sample)",
  place_missing: "Place missing",
};

const SOURCE_TEXT: Record<PopulationRun["source"], string> = {
  lab: "Lab",
  ncbi: "NCBI",
  manual: "New sample",
};

export const pipelineName = (id: string | null) => id ?? "Unknown pipeline";

const dateText = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

function placeText(run: PopulationRun) {
  const { place } = run;
  return (
    [place.locality, place.districtName, place.stateName]
      .filter(Boolean)
      .join(", ") || "Place missing"
  );
}

/** Why `run` can't be ticked now, or null. */
export function unavailableReason(
  run: PopulationRun,
  selected: PopulationRun[],
): string | null {
  if (run.blockedReason) return BLOCKED_TEXT[run.blockedReason];
  if (selected.some((s) => s.jobId === run.jobId)) return null;
  const pipeline = selected[0]?.pipelineId;
  if (selected.length && run.pipelineId !== pipeline)
    return `Different pipeline (selected: ${pipelineName(pipeline ?? null)})`;
  if (selected.some((s) => s.sampleKey === run.sampleKey))
    return "Same sample already selected";
  return null;
}

function Tag({ children }: { children: React.ReactNode }) {
  return (
    <span className="whitespace-nowrap rounded-full border border-grey-20 bg-grey-10 px-1.5 py-px text-[10px] font-medium text-grey-70">
      {children}
    </span>
  );
}

export default function VcfPicker({
  runs,
  loading,
  error,
  selected,
  onChange,
  onRetry,
}: {
  runs: PopulationRun[];
  loading: boolean;
  error: string | null;
  selected: string[];
  onChange: (jobIds: string[]) => void;
  onRetry: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [pipeline, setPipeline] = useState<string>("all");
  const [readyOnly, setReadyOnly] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  // Close on a click outside or Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const byId = useMemo(() => new Map(runs.map((r) => [r.jobId, r])), [runs]);
  const selectedRuns = useMemo(
    () =>
      selected.map((id) => byId.get(id)).filter((r): r is PopulationRun => !!r),
    [selected, byId],
  );

  const pipelines = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of runs) {
      const id = r.pipelineId ?? "";
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [runs]);

  const q = query.trim().toLowerCase();
  const shown = runs.filter((r) => {
    if (pipeline !== "all" && (r.pipelineId ?? "") !== pipeline) return false;
    if (readyOnly && unavailableReason(r, selectedRuns)) return false;
    if (!q) return true;
    return [r.label, r.seqId, placeText(r), r.pipelineId ?? ""]
      .join(" ")
      .toLowerCase()
      .includes(q);
  });
  const ready = runs.filter((r) => !r.blockedReason).length;

  const toggle = (run: PopulationRun) => {
    if (selected.includes(run.jobId))
      onChange(selected.filter((id) => id !== run.jobId));
    else if (!unavailableReason(run, selectedRuns))
      onChange([...selected, run.jobId]);
  };

  // Ticks every row shown that can still be ticked, one at a time, so the
  // pipeline and same-sample rules apply as each is added.
  const selectAllShown = () => {
    const next = [...selectedRuns];
    for (const run of shown) {
      if (next.some((s) => s.jobId === run.jobId)) continue;
      if (!unavailableReason(run, next)) next.push(run);
    }
    onChange(next.map((r) => r.jobId));
  };

  return (
    <div className="relative" ref={boxRef}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="dialog"
        className={`inline-flex h-11 min-w-[260px] items-center justify-between gap-3 rounded-lg border border-grey-20 bg-white px-4 text-base font-semibold text-grey-90 hover:bg-grey-10 ${FOCUS_RING}`}
      >
        <span>
          {selected.length
            ? `${selected.length} VCF${selected.length === 1 ? "" : "s"} selected`
            : "Select VCFs"}
        </span>
        <ChevronDown className="h-4 w-4 text-grey-70" />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Select VCFs"
          className="absolute left-0 top-full z-[1100] mt-2 w-[min(820px,calc(100vw-4rem))] rounded-xl border border-grey-20 bg-white shadow-[0px_12px_24px_-4px_rgba(16,24,40,0.12)]"
        >
          <div className="flex flex-wrap items-center gap-2 border-b border-grey-20 p-3">
            <label className="flex min-w-[220px] flex-1 items-center gap-2 rounded-lg border border-grey-20 px-3 py-2">
              <Search className="h-4 w-4 text-grey-60" />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search sample, Seq ID or place"
                className="w-full bg-transparent text-sm outline-none"
              />
            </label>
            <select
              value={pipeline}
              onChange={(e) => setPipeline(e.target.value)}
              aria-label="Pipeline"
              className="h-10 rounded-lg border border-grey-20 bg-white px-3 text-sm text-grey-90"
            >
              <option value="all">All pipelines ({runs.length})</option>
              {pipelines.map(([id, count]) => (
                <option key={id} value={id}>
                  {pipelineName(id || null)} ({count})
                </option>
              ))}
            </select>
            <label className="flex items-center gap-2 text-sm text-grey-80">
              <input
                type="checkbox"
                checked={readyOnly}
                onChange={(e) => setReadyOnly(e.target.checked)}
                className="h-4 w-4 accent-blue-40"
              />
              Ready to compare only
            </label>
          </div>

          <div className="max-h-[min(420px,55vh)] overflow-y-auto">
            {loading ? (
              <p className="p-6 text-center text-sm text-grey-70">
                Loading VCFs…
              </p>
            ) : error ? (
              <div className="p-6 text-center text-sm text-red-30">
                {error}{" "}
                <button
                  type="button"
                  onClick={onRetry}
                  className="font-semibold text-blue-40 underline"
                >
                  Try again
                </button>
              </div>
            ) : !runs.length ? (
              <p className="p-6 text-center text-sm text-grey-70">
                No finished sequencing runs yet. Runs appear here once they
                complete.
              </p>
            ) : !shown.length ? (
              <p className="p-6 text-center text-sm text-grey-70">
                No VCF matches these filters.
              </p>
            ) : (
              <ul>
                {shown.map((run) => {
                  const checked = selected.includes(run.jobId);
                  const reason = checked
                    ? null
                    : unavailableReason(run, selectedRuns);
                  return (
                    <li
                      key={run.jobId}
                      className="border-b border-grey-20 last:border-b-0"
                    >
                      <label
                        className={`flex items-start gap-3 px-4 py-2.5 ${
                          reason
                            ? "cursor-not-allowed bg-grey-10/60"
                            : "cursor-pointer hover:bg-blue-10"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={!!reason}
                          onChange={() => toggle(run)}
                          className="mt-1 h-4 w-4 shrink-0 accent-blue-40 disabled:cursor-not-allowed"
                        />
                        <div
                          className={`grid min-w-0 flex-1 grid-cols-1 gap-x-4 gap-y-0.5 sm:grid-cols-[minmax(0,1.1fr)_minmax(0,1.6fr)_auto] ${
                            reason ? "opacity-60" : ""
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="truncate font-mono text-sm font-semibold text-grey-90">
                              {run.label}
                            </p>
                            <p className="truncate text-xs text-grey-70">
                              {run.seqId} · {SOURCE_TEXT[run.source]} ·{" "}
                              {pipelineName(run.pipelineId)}
                            </p>
                          </div>
                          <div className="min-w-0">
                            <p
                              className="truncate text-sm text-grey-90"
                              title={placeText(run)}
                            >
                              {placeText(run)}
                            </p>
                            <div className="mt-0.5 flex flex-wrap gap-1">
                              {run.place.precision === "gps" && (
                                <Tag>exact site</Tag>
                              )}
                              {run.place.precision === "state" && (
                                <Tag>state only</Tag>
                              )}
                              {run.place.approximate && <Tag>approximate</Tag>}
                              {!run.collectionDate && <Tag>no date</Tag>}
                            </div>
                          </div>
                          <div className="text-left sm:text-right">
                            <p className="whitespace-nowrap text-sm text-grey-90">
                              {run.collectionDate
                                ? dateText(run.collectionDate)
                                : "—"}
                            </p>
                            <p className="whitespace-nowrap text-xs text-grey-70">
                              {run.variantCount} variants
                            </p>
                          </div>
                          {reason && (
                            <p className="text-xs font-medium text-red-30 sm:col-span-3">
                              {reason}
                            </p>
                          )}
                        </div>
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-grey-20 px-4 py-3">
            <span className="text-sm text-grey-70">
              {selected.length} selected · {ready} of {runs.length} ready to
              compare
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={selectAllShown}
                disabled={!shown.length}
                className={`h-9 rounded-lg border border-grey-20 px-3 text-sm font-semibold text-grey-90 hover:bg-grey-10 disabled:opacity-40 ${FOCUS_RING}`}
              >
                Select all shown
              </button>
              <button
                type="button"
                onClick={() => onChange([])}
                disabled={!selected.length}
                className={`inline-flex h-9 items-center gap-1 rounded-lg border border-grey-20 px-3 text-sm font-semibold text-grey-90 hover:bg-grey-10 disabled:opacity-40 ${FOCUS_RING}`}
              >
                <X className="h-3.5 w-3.5" /> Clear
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className={`h-9 rounded-lg bg-blue-40 px-4 text-sm font-semibold text-white ${FOCUS_RING}`}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
