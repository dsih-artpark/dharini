import { useEffect, useState } from "react";
import { PlayButton } from "@/src/components/monitor/diseases/map-period-filter";
import type { OutbreakYear } from "./diseaseOutbreaks";

// How long each year stays on screen during playback
const PLAY_STEP_MS = 1000;
// The map's own red (see RAMP in diseaseOutbreaks.ts)
const BAR_COLOR = "#dc1a26";

interface OutbreakYearBarProps {
  /** What the bars count, e.g. "FMD cases". */
  title: string;
  years: OutbreakYear[];
  /** The picked year; null adds up every year. */
  year: number | null;
  /** The shown period in words, and its total over all states. */
  period: string;
  total: number | null;
  states: number;
  /** Must keep its identity between renders, or playback restarts its step. */
  onYearChange: (year: number | null) => void;
}

/**
 * The Outbreak layer's year slider, on the map: a bar per year, so the years
 * worth looking at stand out, with a transparent range input over them for
 * dragging, clicking and the keyboard.
 */
export function OutbreakYearBar({
  title,
  years,
  year,
  period,
  total,
  states,
  onYearChange,
}: OutbreakYearBarProps) {
  const [playing, setPlaying] = useState(false);
  const first = years[0]?.year;
  const last = years[years.length - 1]?.year;

  // A single pass that stops on the last year
  useEffect(() => {
    if (!playing) return;
    if (year === null || year >= last) {
      setPlaying(false);
      return;
    }
    const timer = setTimeout(() => onYearChange(year + 1), PLAY_STEP_MS);
    return () => clearTimeout(timer);
  }, [playing, year, last, onYearChange]);

  if (!years.length) return null;

  const togglePlay = () => {
    setPlaying(!playing);
    if (!playing && (year === null || year >= last)) onYearChange(first);
  };
  // Any manual change stops playback
  const pick = (picked: number | null) => {
    setPlaying(false);
    onYearChange(picked);
  };

  // Where the picked year's bar is centred, for the thumb and its tag
  const index = year === null ? null : year - first;
  const position =
    index === null ? "0%" : `${((index + 0.5) / years.length) * 100}%`;
  // The tag takes the place of an end label it would run into
  const nearEnd = (steps: number) => index !== null && steps < 3;

  const highest = Math.max(...years.map((y) => y.total ?? 0));
  const summary =
    total === null
      ? "nothing reported"
      : `${total.toLocaleString()}${states ? ` in ${states} ${states === 1 ? "state" : "states"}` : ""}`;

  return (
    <div className="pointer-events-auto flex max-w-full items-center gap-3 rounded-xl border border-border bg-surface px-3 py-2 shadow-lg">
      <PlayButton playing={playing} onClick={togglePlay} unit="year" compact />
      <button
        type="button"
        aria-pressed={year === null}
        onClick={() => pick(null)}
        className={`h-7 shrink-0 whitespace-nowrap rounded-md border px-2.5 text-xs font-medium ${
          year === null
            ? "border-primary-500 bg-primary-50 text-primary-500"
            : "border-border-strong text-text-primary hover:border-primary-500"
        }`}
      >
        All years
      </button>
      <div className="flex w-[360px] min-w-0 flex-col gap-1">
        <p className="text-xs text-text-secondary">
          <span className="font-semibold text-text-primary">{title}</span>
          {" · "}
          <span className="tabular-nums">
            {period}: {summary}
          </span>
        </p>
        <div className="relative">
          <input
            type="range"
            min={first}
            max={last}
            step={1}
            value={year ?? first}
            onChange={(e) => pick(Number(e.target.value))}
            // Also covers clicking the first year from "all years", where the
            // input's value doesn't change
            onClick={(e) => pick(Number(e.currentTarget.value))}
            aria-label="Outbreak year"
            aria-valuetext={`${year === null ? "All years" : period}: ${summary}`}
            className="peer absolute inset-0 z-10 m-0 h-full w-full cursor-pointer opacity-0"
          />
          <div
            aria-hidden="true"
            className="flex h-9 rounded peer-focus-visible:ring-2 peer-focus-visible:ring-primary-500"
          >
            {years.map((y) => (
              <div
                key={y.year}
                className={`flex h-full min-w-0 flex-1 flex-col justify-end px-px ${
                  y.year === year ? "rounded-t bg-grey-20" : ""
                }`}
              >
                <div
                  className="rounded-t-sm"
                  style={{
                    background: BAR_COLOR,
                    opacity: year === null || y.year === year ? 1 : 0.4,
                    // Small years next to a peak still show as a sliver
                    height: y.total
                      ? `max(2px, ${(y.total / highest) * 100}%)`
                      : 0,
                  }}
                />
              </div>
            ))}
          </div>
          {/* The slider's track, with its thumb under the picked year */}
          <div aria-hidden="true" className="flex h-3 items-center">
            <div className="relative h-1 w-full rounded-full bg-primary-100">
              {index !== null && (
                <span
                  className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-primary-500 shadow transition-[left] duration-150 motion-reduce:transition-none"
                  style={{ left: position }}
                />
              )}
            </div>
          </div>
        </div>
        <div
          aria-hidden="true"
          className="relative flex h-[18px] items-center justify-between text-[11px] leading-none tabular-nums text-text-secondary"
        >
          <span className={nearEnd(index ?? 0) ? "invisible" : ""}>
            {first}
          </span>
          <span
            className={
              nearEnd(years.length - 1 - (index ?? 0)) ? "invisible" : ""
            }
          >
            {last}
          </span>
          {/* The picked year under the thumb, kept inside the bar's ends */}
          {index !== null && (
            <span
              className="absolute top-0 -translate-x-1/2 whitespace-nowrap rounded-md bg-primary-500 px-1.5 py-[3px] text-xs font-semibold leading-3 text-text-inverse transition-[left] duration-150 motion-reduce:transition-none"
              style={{
                left: `clamp(19px, ${position}, calc(100% - 19px))`,
              }}
            >
              {year}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
