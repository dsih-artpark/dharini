import { ArrowRight } from "lucide-react";

/** Opens the Population analysis screen, the step after the sequencing runs. */
export default function PopulationAnalysisButton({
  onClick,
}: {
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-blue-40 bg-white px-5 text-base font-semibold text-blue-40 transition-colors duration-200 hover:bg-blue-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-40 focus-visible:ring-offset-2 motion-reduce:transition-none"
    >
      Population analysis
      <ArrowRight className="h-5 w-5" aria-hidden="true" />
    </button>
  );
}
