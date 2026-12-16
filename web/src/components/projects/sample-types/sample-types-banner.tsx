"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";

import { getProjectSampleTypesApi } from "@/src/app/(dashboard)/projects/[id]/sample-types/loader";

// New projects start with no sample types, and collectors can't record
// samples until some exist, so the project page says so up front.
export default function SampleTypesBanner() {
  const { id } = useParams<{ id: string }>();
  const [isEmpty, setIsEmpty] = useState<boolean>(false);

  useEffect(() => {
    let ignore = false;
    setIsEmpty(false);
    getProjectSampleTypesApi(id)
      .then((res) => {
        if (!ignore && res.success) setIsEmpty((res.data ?? []).length === 0);
      })
      .catch((e) => console.error("Error fetching sample types", e));
    return () => {
      ignore = true;
    };
  }, [id]);

  if (!isEmpty) return null;

  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-yellow-20 bg-yellow-10 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-sm font-medium text-grey-80">
        No sample types yet. Add them before collecting samples.
      </p>
      <Link
        href={`/projects/${id}/sample-types`}
        className="text-sm font-semibold text-blue-40 hover:underline"
      >
        Set up sample types
      </Link>
    </div>
  );
}
