"use client";

import { useParams } from "next/navigation";
import { useAtomValue } from "jotai";

import Breadcrumb from "@/src/components/ui/breadcrumb";
import ProjectSampleTypes from "@/src/components/projects/sample-types/project-sample-types";
import { projectAtom } from "@/src/store/projectAtom";

export default function ProjectSampleTypesPage() {
  const { id } = useParams<{ id: string }>();
  const project = useAtomValue(projectAtom);

  return (
    <div className="dashboard-page-shell flex flex-col gap-6 bg-subtle">
      <Breadcrumb
        className="!border-0 !bg-transparent !p-0"
        path={[
          {
            name: project?.id === id ? project.name : "Project",
            href: `/projects/${id}`,
          },
          { name: "Sample Types", href: `/projects/${id}/sample-types` },
        ]}
      />
      <ProjectSampleTypes />
    </div>
  );
}
