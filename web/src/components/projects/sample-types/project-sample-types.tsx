"use client";

import { useAtom } from "jotai";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "react-toastify";

import ImportSampleTypesModal from "@/src/components/projects/sample-types/import-sample-types-modal";
import CustomModal from "@/src/components/ui/custom-modal";
import Loader from "@/src/components/ui/loader";
import Select from "@/src/components/ui/select";
import Tabs from "@/src/components/ui/tabs";
import { getProjectDetailApi } from "@/src/app/(dashboard)/projects/[id]/loader";
import {
  fetchDisease,
  fetchSurveillanceTypes,
} from "@/src/app/(dashboard)/project-onboarding/loader";
import {
  createProjectSampleTypeApi,
  getProjectSampleTypesApi,
  getSampleTypeNameSuggestionsApi,
  updateProjectSampleTypeApi,
  type ProjectSampleTypeInput,
} from "@/src/app/(dashboard)/projects/[id]/sample-types/loader";
import { projectAtom } from "@/src/store/projectAtom";
import type { SampleType } from "@/src/types/sample";
import type { Disease } from "@/src/types/global";

const EMPTY_FORM = {
  name: "",
  emojiIcon: "",
  abbreviation: "",
  surveillanceType: "",
  diseaseShortNames: [] as string[],
};

const normalizeName = (name: string) => name.trim().toLowerCase();

// One tab per surveillance type. "Other" only shows up for old types that
// have none.
const SURVEILLANCE_TABS = ["Environmental", "Clinical"];
const OTHER_TAB = "Other";

const tabOf = (surveillanceName?: string) =>
  SURVEILLANCE_TABS.find((tab) => tab === surveillanceName) ?? OTHER_TAB;

export default function ProjectSampleTypes() {
  const { id } = useParams<{ id: string }>();
  const [project, setProject] = useAtom(projectAtom);

  const [sampleTypes, setSampleTypes] = useState<SampleType[]>([]);
  const [canManage, setCanManage] = useState<boolean>(false);
  const [nameSuggestions, setNameSuggestions] = useState<string[]>([]);
  // Every surveillance type (any is allowed), and every disease for a project
  // set up without any: the backend then accepts all of them.
  const [allSurveillanceTypes, setAllSurveillanceTypes] = useState<
    { id: string; name: string }[]
  >([]);
  const [allDiseases, setAllDiseases] = useState<Disease[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);

  const [activeTab, setActiveTab] = useState<string>(SURVEILLANCE_TABS[0]);
  const [isImportOpen, setIsImportOpen] = useState<boolean>(false);
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [editingSampleType, setEditingSampleType] = useState<SampleType | null>(
    null,
  );
  const [formData, setFormData] = useState(EMPTY_FORM);

  // The project atom can still hold the project visited before this one.
  useEffect(() => {
    if (project?.id === id) return;
    getProjectDetailApi(id)
      .then(({ data }) => setProject(data))
      .catch((e: Error) =>
        toast.error(e?.message ?? "Error fetching project details"),
      );
  }, [id, project?.id, setProject]);

  const fetchSampleTypes = useCallback(async () => {
    try {
      setLoading(true);
      const res = await getProjectSampleTypesApi(id, { includeInactive: true });
      if (res.success) {
        setSampleTypes(res.data ?? []);
        setCanManage(!!res.canManage);
      }
    } catch (e: unknown) {
      toast.error((e as Error)?.message || "Failed to fetch sample types");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    fetchSampleTypes();
  }, [fetchSampleTypes]);

  useEffect(() => {
    if (!canManage) return;
    fetchSurveillanceTypes()
      .then((res) => {
        if (res.success) setAllSurveillanceTypes(res.data ?? []);
      })
      .catch((e) => console.error("Error fetching surveillance types", e));
    fetchDisease()
      .then((res) => {
        if (res.success) setAllDiseases(res.data ?? []);
      })
      .catch((e) => console.error("Error fetching diseases", e));
  }, [canManage]);

  useEffect(() => {
    if (!canManage) return;
    getSampleTypeNameSuggestionsApi(id)
      .then((res) => {
        if (res.success) setNameSuggestions(res.data ?? []);
      })
      .catch((e) => console.error("Error fetching name suggestions", e));
  }, [canManage, id]);

  // Only offer names this project doesn't already have.
  const suggestions = useMemo(() => {
    const taken = new Set(sampleTypes.map((st) => normalizeName(st.name)));
    return nameSuggestions.filter((name) => !taken.has(normalizeName(name)));
  }, [nameSuggestions, sampleTypes]);

  // Collectors pick Clinical or Environmental on each visit, so every
  // surveillance type is offered, not only the project's.
  const surveillanceOptions = useMemo(
    () => allSurveillanceTypes.map((s) => ({ label: s.name, value: s.id })),
    [allSurveillanceTypes],
  );

  // The project's own diseases, or all of them when the project has none set.
  // Imported types can also be tagged with diseases the project doesn't have;
  // those are listed while editing so saving doesn't silently drop them.
  const diseaseOptions = useMemo(() => {
    const own = project?.id === id ? (project?.diseases ?? []) : [];
    const options = (own.length ? own : allDiseases).map((d) => ({
      label: d.name,
      value: d.shortName || d.name,
    }));
    const extra = (editingSampleType?.diseaseShortNames ?? [])
      .filter((tag) => !options.some((o) => o.value === tag))
      .map((tag) => ({
        label: allDiseases.find((d) => d.shortName === tag)?.name ?? tag,
        value: tag,
      }));
    return [...options, ...extra];
  }, [project, id, allDiseases, editingSampleType]);

  const countIn = (tab: string) =>
    sampleTypes.filter((st) => tabOf(st.surveillanceType?.name) === tab).length;
  const tabs = [...SURVEILLANCE_TABS, OTHER_TAB]
    .filter((tab) => tab !== OTHER_TAB || countIn(OTHER_TAB) > 0)
    .map((tab) => ({ id: tab, label: `${tab} (${countIn(tab)})` }));
  const visibleSampleTypes = sampleTypes.filter(
    (st) => tabOf(st.surveillanceType?.name) === activeTab,
  );

  const handleOpenModal = (st?: SampleType) => {
    if (st) {
      setEditingSampleType(st);
      setFormData({
        name: st.name,
        emojiIcon: st.emojiIcon || "",
        abbreviation: st.abbreviation || "",
        surveillanceType: st.surveillanceType?.id || "",
        diseaseShortNames: st.diseaseShortNames || [],
      });
    } else {
      setEditingSampleType(null);
      // Start on the surveillance type of the open tab.
      setFormData({
        ...EMPTY_FORM,
        surveillanceType:
          allSurveillanceTypes.find((s) => s.name === activeTab)?.id ?? "",
      });
    }
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setEditingSampleType(null);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: name === "abbreviation" ? value.toUpperCase() : value,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim() || !formData.surveillanceType) {
      toast.error("Name and Surveillance Type are required");
      return;
    }

    const payload: ProjectSampleTypeInput = {
      ...formData,
      name: formData.name.trim(),
    };

    try {
      setSaving(true);
      const res = editingSampleType
        ? await updateProjectSampleTypeApi(id, editingSampleType.id, payload)
        : await createProjectSampleTypeApi(id, payload);

      if (res.success) {
        toast.success(
          editingSampleType ? "Sample Type updated" : "Sample Type created",
        );
        // Show the tab the saved type is in.
        setActiveTab(tabOf(res.data?.surveillanceType?.name));
        handleCloseModal();
        fetchSampleTypes();
      }
    } catch (e: unknown) {
      toast.error((e as Error)?.message || "Something went wrong");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (st: SampleType) => {
    const nextStatus = st.status === "inactive" ? "active" : "inactive";
    try {
      setSaving(true);
      const res = await updateProjectSampleTypeApi(id, st.id, {
        status: nextStatus,
      });
      if (res.success) {
        toast.success(
          nextStatus === "active"
            ? "Sample Type activated"
            : "Sample Type deactivated",
        );
        fetchSampleTypes();
      }
    } catch (e: unknown) {
      toast.error((e as Error)?.message || "Something went wrong");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-grey-20 bg-white px-6 py-6 shadow-card">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1">
          <h2 className="text-xl font-semibold text-grey-90">Sample Types</h2>
          <p className="text-sm text-grey-60">
            What collectors can pick in this project.
          </p>
        </div>
        {canManage && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setIsImportOpen(true)}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-primary-500 px-4 py-2.5 text-sm font-medium text-primary-500 transition-colors hover:bg-primary-50"
            >
              Import
            </button>
            <button
              type="button"
              onClick={() => handleOpenModal()}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-40 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-primary-700"
            >
              Add Sample Type
            </button>
          </div>
        )}
      </div>

      {loading && sampleTypes.length === 0 ? (
        <div className="flex justify-center py-8">
          <Loader />
        </div>
      ) : sampleTypes.length === 0 ? (
        <div className="rounded-lg border border-dashed border-grey-30 px-6 py-10 text-center text-grey-60">
          No sample types yet.
          {canManage
            ? " Import ready-made ones or add your own before collecting samples."
            : " Ask a project admin to add them before collecting samples."}
        </div>
      ) : (
        <div className="flex flex-col">
          <div className="border-b border-grey-20 [&>div]:gap-6">
            <Tabs
              tabs={tabs}
              selected={activeTab}
              onTabClick={(tab) => setActiveTab(tab.id)}
            />
          </div>

          {visibleSampleTypes.length === 0 ? (
            <p className="py-10 text-center text-sm text-grey-60">
              No {activeTab.toLowerCase()} sample types yet.
            </p>
          ) : (
            <div className="mt-4 overflow-x-auto rounded-lg border border-grey-30">
              <table className="w-full min-w-[640px] table-fixed text-left text-sm">
                <thead>
                  <tr className="border-b border-grey-20 text-xs text-grey-60">
                    <th className="w-[36%] px-3 py-3 font-medium">Name</th>
                    <th className="w-[14%] px-3 py-3 font-medium">
                      Abbreviation
                    </th>
                    <th className="w-[20%] px-3 py-3 font-medium">Diseases</th>
                    <th className="w-[12%] px-3 py-3 font-medium">Status</th>
                    {canManage && (
                      <th className="px-3 py-3">
                        <span className="sr-only">Actions</span>
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-grey-20">
                  {visibleSampleTypes.map((st) => {
                    const isInactive = st.status === "inactive";
                    return (
                      <tr key={st.id} className="odd:bg-white even:bg-blue-10">
                        <td className="px-3 py-2.5">
                          <div
                            className={`flex items-center gap-3 ${isInactive ? "opacity-50" : ""}`}
                          >
                            <span
                              className="w-6 shrink-0 text-center text-lg leading-none"
                              aria-hidden="true"
                            >
                              {st.emojiIcon}
                            </span>
                            <span className="font-medium text-grey-90">
                              {st.name}
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-grey-70">
                          {st.abbreviation || "–"}
                        </td>
                        <td className="px-3 py-2.5 text-grey-70">
                          {st.diseaseShortNames?.length
                            ? st.diseaseShortNames.join(", ")
                            : "–"}
                        </td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`inline-flex items-center gap-2 ${isInactive ? "text-grey-60" : "text-grey-80"}`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${isInactive ? "bg-grey-40" : "bg-green-30"}`}
                              aria-hidden="true"
                            />
                            {isInactive ? "Inactive" : "Active"}
                          </span>
                        </td>
                        {canManage && (
                          <td className="px-3 py-2.5">
                            <div className="flex items-center justify-end gap-4 font-medium">
                              <button
                                type="button"
                                onClick={() => handleOpenModal(st)}
                                className="text-blue-40 hover:underline"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => handleToggleStatus(st)}
                                className="w-[70px] text-left text-grey-70 hover:underline disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                {isInactive ? "Activate" : "Deactivate"}
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {isImportOpen && (
        <ImportSampleTypesModal
          projectId={id}
          onClose={() => setIsImportOpen(false)}
          onImported={fetchSampleTypes}
        />
      )}

      <CustomModal isOpen={isModalOpen}>
        <div className="flex w-full max-w-md flex-col gap-4 rounded-lg bg-white p-6 shadow-xl">
          <div className="flex items-center justify-between border-b pb-3">
            <h3 className="text-lg font-semibold text-grey-80">
              {editingSampleType ? "Edit Sample Type" : "Add Sample Type"}
            </h3>
            <button
              type="button"
              onClick={handleCloseModal}
              className="text-grey-60 hover:text-grey-80"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className="h-6 w-6"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M6 18L18 6M6 6l12 12"
                />
              </svg>
            </button>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <label className="text-sm font-medium text-grey-70">Name</label>
              <input
                type="text"
                name="name"
                list="sample-type-name-suggestions"
                value={formData.name}
                onChange={handleChange}
                className="rounded border border-grey-30 px-3 py-2 text-sm text-grey-80 focus:border-blue-40 focus:outline-none"
                placeholder="e.g. Blood, Water"
                autoComplete="off"
                required
              />
              <datalist id="sample-type-name-suggestions">
                {suggestions.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
              <span className="text-xs text-grey-60">
                Use the same name as other projects for the same sample type so
                comparisons line up.
              </span>
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-sm font-medium text-grey-70">
                Emoji Icon
              </label>
              <input
                type="text"
                name="emojiIcon"
                value={formData.emojiIcon}
                onChange={handleChange}
                className="rounded border border-grey-30 px-3 py-2 text-sm text-grey-80 focus:border-blue-40 focus:outline-none"
                placeholder="e.g. 🩸, 🚰"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-sm font-medium text-grey-70">
                Abbreviation (e.g. CL, or NA/EN)
              </label>
              <input
                type="text"
                name="abbreviation"
                value={formData.abbreviation}
                onChange={handleChange}
                className="rounded border border-grey-30 px-3 py-2 font-mono text-sm font-bold uppercase text-grey-80 focus:border-blue-40 focus:outline-none"
                placeholder="e.g. CL"
                maxLength={8}
              />
              <span className="text-xs text-grey-60">
                Plain codes combine with the species (CH/CL/26-07/100001). A
                code with a slash replaces the species too (NA/EN/26-07/100001).
              </span>
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-sm font-medium text-grey-70">
                Surveillance Type
              </label>
              <Select
                name="surveillanceType"
                options={surveillanceOptions}
                defaultValue={formData.surveillanceType}
                onChange={(e) =>
                  setFormData((p) => ({
                    ...p,
                    surveillanceType: e.target.value,
                  }))
                }
                placeholder="Select Surveillance Type"
                className="w-full"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-sm font-medium text-grey-70">
                Diseases
              </label>
              <Select
                name="diseaseShortNames"
                options={diseaseOptions}
                defaultValue={formData.diseaseShortNames}
                isMulti={true}
                placeholder="Select Diseases"
                onChange={(e) => {
                  const val = e.target.value as unknown as string[];
                  setFormData((p) => ({
                    ...p,
                    diseaseShortNames: Array.isArray(val) ? val : [val],
                  }));
                }}
                className="w-full"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="mt-2 flex h-10 w-full items-center justify-center rounded bg-blue-40 py-2 font-medium text-white transition hover:bg-blue-50 disabled:cursor-not-allowed disabled:bg-grey-30"
            >
              {saving ? (
                <Loader />
              ) : editingSampleType ? (
                "Save Changes"
              ) : (
                "Create"
              )}
            </button>
          </form>
        </div>
      </CustomModal>
    </section>
  );
}
