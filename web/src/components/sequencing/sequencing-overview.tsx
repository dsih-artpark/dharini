"use client";

// Sequencing → Overview: a short guide to the two steps on this page.
// Step 1 (Mutation visualisation) runs one sample through a pipeline;
// step 2 (Population analysis) compares finished runs on an India map.
import { ArrowRight, Dna, Users } from "lucide-react";

export type OverviewTarget = "sequencing" | "population-analysis";

const FOCUS_RING =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-40 focus-visible:ring-offset-2";

const STEP_CARDS: {
  target: OverviewTarget;
  icon: typeof Dna;
  badge: string;
  title: string;
  eyebrow: string;
  description: string;
  steps: string[];
  link: string;
}[] = [
  {
    target: "sequencing",
    icon: Dna,
    badge: "Start here",
    title: "1. Mutation visualisation",
    eyebrow: "Step 1 · One or more samples",
    description:
      "Run samples through a sequencing pipeline and inspect each one's annotated variants against the reference genome.",
    steps: [
      "Choose a pipeline",
      "Pick a sample: lab sample, NCBI accession or new sample (FASTA takes several at once)",
      "Add the file (NCBI genomes are fetched for you)",
      "Review the variant report",
      "Download the VCF and other results",
    ],
    link: "Start with mutation visualisation",
  },
  {
    target: "population-analysis",
    icon: Users,
    badge: "Next step",
    title: "2. Population analysis",
    eyebrow: "Step 2 · Many samples",
    description:
      "Compare finished runs from one pipeline and see where each mutation is found across India.",
    steps: [
      "Select at least 2 finished runs",
      "Press Run",
      "Filter by impact and gene",
      "Choose a mutation",
      "Explore the India map and timeline",
    ],
    link: "Open population analysis",
  },
];

export default function SequencingOverview({
  onOpen,
}: {
  onOpen: (target: OverviewTarget) => void;
}) {
  return (
    <div className="min-h-screen bg-grey-10 px-8 py-8">
      <div className="mx-auto flex max-w-6xl flex-col gap-8">
        <header>
          <h1 className="text-[28px] font-semibold leading-9 text-grey-90">
            Genomic analysis
          </h1>
          <p className="mt-1 text-base text-grey-70">
            A two-step workflow: from one sample&apos;s mutations to their
            spread across India.
          </p>
        </header>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {STEP_CARDS.map((card) => {
            const Icon = card.icon;
            return (
              // The whole card is clickable: its link button stretches over it
              // (after:inset-0), so each card is still one labelled control.
              <section
                key={card.target}
                className="group relative flex cursor-pointer flex-col rounded-2xl border border-grey-20 bg-white p-7 shadow-[0px_1px_2px_0px_rgba(16,24,40,0.05)] transition duration-200 ease-out focus-within:scale-[1.02] focus-within:shadow-lg hover:scale-[1.02] hover:shadow-lg motion-reduce:transition-none motion-reduce:focus-within:scale-100 motion-reduce:hover:scale-100"
              >
                <div className="flex items-start justify-between gap-4">
                  <span className="grid h-12 w-12 place-items-center rounded-xl bg-blue-10 text-blue-40">
                    <Icon className="h-6 w-6" aria-hidden="true" />
                  </span>
                  <span className="rounded-full bg-green-10 px-3 py-1 text-sm font-medium text-green-30">
                    {card.badge}
                  </span>
                </div>
                <h2 className="mt-6 text-xl font-semibold text-grey-90">
                  {card.title}
                </h2>
                <p className="mt-1 text-xs font-semibold uppercase tracking-wider text-grey-70">
                  {card.eyebrow}
                </p>
                <p className="mt-4 text-base text-grey-70">
                  {card.description}
                </p>
                <ol className="mt-6 flex flex-col gap-3 border-t border-grey-20 pt-6">
                  {card.steps.map((step, i) => (
                    <li
                      key={step}
                      className="flex items-center gap-3 text-base text-grey-90"
                    >
                      <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full border border-grey-20 bg-grey-10 text-xs font-semibold text-grey-70">
                        {i + 1}
                      </span>
                      {step}
                    </li>
                  ))}
                </ol>
                <button
                  type="button"
                  onClick={() => onOpen(card.target)}
                  className={`mt-auto inline-flex items-center gap-2 self-start rounded-md pt-7 text-base font-semibold text-blue-40 after:absolute after:inset-0 after:rounded-2xl group-hover:underline ${FOCUS_RING}`}
                >
                  {card.link}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
