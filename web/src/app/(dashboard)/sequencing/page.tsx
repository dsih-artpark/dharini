"use client";

import { Suspense, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import SequencingDashboard from "@/src/components/sequencing/sequencing-dashboard";
import SequencingOverview, {
  type OverviewTarget,
} from "@/src/components/sequencing/sequencing-overview";
import Spinner from "@/src/components/ui/spinner";

// Browser-only: the map (Leaflet) needs `window`.
const PopulationAnalysis = dynamic(
  () =>
    import("@/src/components/sequencing/population-analysis/population-analysis"),
  {
    ssr: false,
    loading: () => (
      <div className="flex justify-center py-10">
        <Spinner />
      </div>
    ),
  },
);

const FOCUS_RING =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-40 focus-visible:ring-offset-2";

type SequencingView = "overview" | OverviewTarget;

function viewFromParam(value: string | null): SequencingView {
  return value === "sequencing" || value === "population-analysis"
    ? value
    : "overview";
}

function BackToOverview({ onClick }: { onClick: () => void }) {
  return (
    <div className="bg-grey-0 px-8 pt-6">
      <button
        type="button"
        onClick={onClick}
        className={`inline-flex items-center gap-1.5 rounded-md text-sm font-semibold text-blue-40 hover:underline ${FOCUS_RING}`}
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Overview
      </button>
    </div>
  );
}

// The Overview opens by default; its cards open the two screens. The open
// screen is kept in `?tab=` so a reload or a shared link opens the same one.
// Opening a screen adds a history entry, so the browser's Back button returns
// to the Overview. Each screen mounts on its first visit and then stays
// mounted, so going back to it keeps its state.
function SequencingScreens() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const view = viewFromParam(searchParams.get("tab"));
  const [opened, setOpened] = useState<ReadonlySet<SequencingView>>(
    () => new Set([view]),
  );
  // Whether the history entry before this screen is the Overview, i.e. the
  // screen was opened from its card. After a reload, a shared link or a move
  // from one screen to the other it isn't, so the back link then replaces the
  // screen instead of going back.
  const openedFromOverview = useRef(false);
  const isMounted = (screen: OverviewTarget) =>
    opened.has(screen) || view === screen;

  const hrefFor = (target: SequencingView) => {
    const params = new URLSearchParams(searchParams.toString());
    if (target === "overview") params.delete("tab");
    else params.set("tab", target);
    const query = params.toString();
    return query ? `${pathname}?${query}` : pathname;
  };

  const openScreen = (screen: OverviewTarget) => {
    setOpened((current) => new Set(current).add(screen));
    openedFromOverview.current = view === "overview";
    router.push(hrefFor(screen), { scroll: false });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const backToOverview = () => {
    if (openedFromOverview.current) router.back();
    else router.replace(hrefFor("overview"), { scroll: false });
    openedFromOverview.current = false;
    window.scrollTo({ top: 0 });
  };

  return (
    <div className="min-h-screen bg-grey-0">
      {view === "overview" && <SequencingOverview onOpen={openScreen} />}
      {isMounted("sequencing") && (
        <div hidden={view !== "sequencing"}>
          <BackToOverview onClick={backToOverview} />
          <SequencingDashboard
            onOpenPopulationAnalysis={() => openScreen("population-analysis")}
          />
        </div>
      )}
      {isMounted("population-analysis") && (
        <div hidden={view !== "population-analysis"}>
          <BackToOverview onClick={backToOverview} />
          <PopulationAnalysis active={view === "population-analysis"} />
        </div>
      )}
    </div>
  );
}

export default function Sequencing() {
  return (
    // useSearchParams needs a Suspense boundary in the App Router.
    <Suspense
      fallback={
        <div className="flex justify-center py-10">
          <Spinner />
        </div>
      }
    >
      <SequencingScreens />
    </Suspense>
  );
}
