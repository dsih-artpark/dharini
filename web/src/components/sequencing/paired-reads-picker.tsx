"use client";

import { ArrowLeftRight, CheckCircle2, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import {
  comparePair,
  PAIR_PROBLEMS,
  readFastqHead,
  type PairVerdict,
} from "./fastq-pair-check";

/** Whether the two files are a pair; null until both are in. */
export function usePairVerdict(
  r1: File | null,
  r2: File | null,
): PairVerdict | "checking" | null {
  const [checked, setChecked] = useState<{
    r1: File;
    r2: File;
    verdict: PairVerdict;
  } | null>(null);

  useEffect(() => {
    if (!r1 || !r2) return;
    let isCurrent = true;
    Promise.all([readFastqHead(r1), readFastqHead(r2)]).then(
      ([head1, head2]) => {
        if (isCurrent)
          setChecked({
            r1,
            r2,
            verdict: comparePair(
              { file: r1, head: head1 },
              { file: r2, head: head2 },
            ),
          });
      },
    );
    return () => {
      isCurrent = false;
    };
  }, [r1, r2]);

  if (!r1 || !r2) return null;
  return checked?.r1 === r1 && checked.r2 === r2 ? checked.verdict : "checking";
}

/** The R1 and R2 boxes side by side, and what the pair check found. */
export default function PairedReadsPicker({
  id,
  r1Box,
  r2Box,
  verdict,
  onSwap,
  disabled,
}: {
  id: string;
  r1Box: React.ReactNode;
  r2Box: React.ReactNode;
  verdict: ReturnType<typeof usePairVerdict>;
  onSwap: () => void;
  disabled: boolean;
}) {
  const problem =
    verdict && verdict !== "checking" ? PAIR_PROBLEMS[verdict] : undefined;
  return (
    <div id={id}>
      <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
        <div className="min-w-0">{r1Box}</div>
        <div className="min-w-0">{r2Box}</div>
      </div>
      {problem && (
        <div
          role="alert"
          className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-red-10 px-4 py-2.5 text-sm text-red-30"
        >
          <p className="flex min-w-0 items-start gap-2">
            <TriangleAlert
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            {problem}
          </p>
          {verdict === "swapped" && (
            <button
              type="button"
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-grey-20 bg-white px-3 text-sm font-semibold text-grey-90 hover:bg-grey-10 disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-40"
              onClick={onSwap}
              disabled={disabled}
            >
              <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
              Swap files
            </button>
          )}
        </div>
      )}
      {verdict === "match" && (
        <p
          role="status"
          className="mt-3 flex items-center gap-1.5 text-sm text-green-30"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          R1 and R2 are a pair.
        </p>
      )}
      {verdict === "unconfirmed" && (
        <p role="status" className="mt-3 text-sm text-grey-70">
          Couldn&apos;t confirm these are a pair. Check them before you run.
        </p>
      )}
    </div>
  );
}
