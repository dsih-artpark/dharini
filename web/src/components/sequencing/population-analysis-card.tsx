import { ArrowRight, FileOutput } from "lucide-react";

/** Closes the records page: points to Population analysis, the next step. */
export default function PopulationAnalysisCard({
  onOpen,
}: {
  onOpen: () => void;
}) {
  return (
    <section
      aria-labelledby="population-analysis-card-title"
      className="flex flex-col gap-5 rounded-2xl border border-blue-20 bg-blue-10 p-6 md:flex-row md:items-center md:justify-between"
    >
      <div className="flex items-start gap-4">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white text-blue-40">
          <FileOutput className="h-5 w-5" aria-hidden="true" />
        </span>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-blue-40">
            Continue to step 2
          </p>
          <h2
            id="population-analysis-card-title"
            className="mt-1 text-lg font-semibold text-grey-90"
          >
            Use your VCFs in Population analysis
          </h2>
        </div>
      </div>
      <button
        type="button"
        onClick={onOpen}
        className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-lg bg-blue-40 px-5 text-base font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-40 focus-visible:ring-offset-2"
      >
        Go to Population analysis
        <ArrowRight className="h-5 w-5" aria-hidden="true" />
      </button>
    </section>
  );
}
