"use client";

// District list beside the map, ported from the lsdv-snp-explorer's
// DistrictPanel.tsx: districts with samples carrying the selection, grouped
// by state (collapsible), most samples first; hover highlights the place on
// the map, click zooms to it. New here: samples whose district is not known
// (state-level NCBI places) are listed as "District unknown" in their state.
import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Search } from "lucide-react";
import { OTHER_STATE_COLOR } from "./analysis-data";
import type { PopulationSample } from "./types";

/** The map area a sample counts towards: its district, else its state. */
export function areaKey(sample: PopulationSample) {
  return sample.place.districtLgd
    ? `d:${sample.place.districtLgd}`
    : `s:${sample.place.stateLgd ?? "?"}`;
}

type Row = { key: string; name: string; samples: number; mutations: number };
type StateGroup = { state: string; rows: Row[]; samples: number };

const SEARCH_FROM = 12;

export default function DistrictPanel({
  samples,
  counts,
  colors,
  focus,
  selected,
  onSelect,
  onHover,
  className = "",
}: {
  /** Samples carrying the selection that are on the map now. */
  samples: PopulationSample[];
  /** "All …" mode: how many of the selected mutations each sample carries. */
  counts: Map<string, number> | null;
  colors: Map<string, string>;
  focus: string | null;
  selected: string | null;
  onSelect: (key: string | null) => void;
  onHover: (key: string | null) => void;
  className?: string;
}) {
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");

  const groups = useMemo<StateGroup[]>(() => {
    const byState = new Map<string, Map<string, Row>>();
    for (const s of samples) {
      const state = s.place.stateName ?? "Unknown state";
      const rows = byState.get(state) ?? new Map<string, Row>();
      byState.set(state, rows);
      const key = areaKey(s);
      const row = rows.get(key) ?? {
        key,
        name: s.place.districtName ?? "District unknown",
        samples: 0,
        mutations: 0,
      };
      row.samples += 1;
      row.mutations += counts?.get(s.jobId) ?? 0;
      rows.set(key, row);
    }
    return [...byState]
      .map(([state, rows]) => {
        const list = [...rows.values()].sort(
          (a, b) =>
            // "District unknown" last in its state.
            Number(a.key.startsWith("s:")) - Number(b.key.startsWith("s:")) ||
            b.samples - a.samples ||
            a.name.localeCompare(b.name),
        );
        return {
          state,
          rows: list,
          samples: list.reduce((n, r) => n + r.samples, 0),
        };
      })
      .sort((a, b) => b.samples - a.samples || a.state.localeCompare(b.state));
  }, [samples, counts]);

  const total = groups.reduce((n, g) => n + g.rows.length, 0);
  const q = query.trim().toLowerCase();
  const toggle = (state: string) =>
    setClosed((current) => {
      const next = new Set(current);
      if (next.has(state)) next.delete(state);
      else next.add(state);
      return next;
    });
  const swatch = (state: string) => colors.get(state) ?? OTHER_STATE_COLOR;

  return (
    <aside
      className={`flex min-h-0 flex-col rounded-lg border border-grey-20 bg-white text-sm ${className}`}
      aria-label="Districts"
    >
      <div className="border-b border-grey-20 px-3 py-2">
        <p className="text-sm font-semibold text-grey-90">Districts</p>
        <p className="text-[11px] text-grey-70">
          samples with the {counts ? "selection · n = mutations" : "mutation"} ·
          click to zoom
        </p>
        {total >= SEARCH_FROM && (
          <label className="mt-2 flex items-center gap-1.5 rounded-md border border-grey-20 bg-white px-2 py-1">
            <Search className="h-3.5 w-3.5 text-grey-60" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Find district"
              className="w-full bg-transparent text-xs outline-none"
            />
          </label>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-1.5 py-1.5">
        {groups.map((g) => {
          const rows = q
            ? g.rows.filter((r) => r.name.toLowerCase().includes(q))
            : g.rows;
          if (q && !rows.length) return null;
          const open = q !== "" || !closed.has(g.state);
          const dim = focus && focus !== g.state;
          return (
            <div
              key={g.state}
              className={`mb-1 transition-opacity ${dim ? "opacity-40" : ""}`}
            >
              <button
                type="button"
                onClick={() => toggle(g.state)}
                aria-expanded={open}
                className="flex w-full items-center gap-1.5 rounded-md px-1.5 py-1 text-left font-medium text-grey-90 hover:bg-grey-10"
              >
                {open ? (
                  <ChevronDown className="h-3.5 w-3.5" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" />
                )}
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ background: swatch(g.state) }}
                />
                <span className="flex-1 truncate">{g.state}</span>
                <span className="font-mono text-xs text-grey-70">
                  {g.samples}
                </span>
              </button>
              {open && (
                <ul className="ml-4">
                  {rows.map((r) => {
                    const isSel = selected === r.key;
                    return (
                      <li key={r.key}>
                        <button
                          type="button"
                          onClick={() => onSelect(isSel ? null : r.key)}
                          onMouseEnter={() => onHover(r.key)}
                          onMouseLeave={() => onHover(null)}
                          aria-pressed={isSel}
                          className={`flex w-full items-center gap-1.5 rounded-md px-1.5 py-0.5 text-left text-xs text-grey-90 hover:bg-grey-10 ${
                            isSel ? "bg-blue-10 font-semibold" : ""
                          }`}
                        >
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ background: swatch(g.state) }}
                          />
                          <span
                            className={`flex-1 truncate ${r.key.startsWith("s:") ? "italic text-grey-70" : ""}`}
                            title={r.name}
                          >
                            {r.name}
                          </span>
                          <span className="font-mono">
                            {r.samples}
                            {counts && (
                              <span className="text-blue-40">
                                {" "}
                                · {r.mutations}
                              </span>
                            )}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
        {!groups.length && (
          <p className="px-2 py-3 text-xs text-grey-70">
            No sample carries this selection.
          </p>
        )}
        {q &&
          groups.every(
            (g) => !g.rows.some((r) => r.name.toLowerCase().includes(q)),
          ) && (
            <p className="px-2 py-3 text-xs text-grey-70">
              No district matches “{query}”.
            </p>
          )}
      </div>
    </aside>
  );
}
