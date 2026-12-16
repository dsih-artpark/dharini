"use client";

import { useEffect, useState } from "react";
import { toast } from "react-toastify";

import CustomModal from "@/src/components/ui/custom-modal";
import Loader from "@/src/components/ui/loader";
import {
  getSampleTypeImportOptionsApi,
  importSampleTypesApi,
  type SampleTypeImportOption,
} from "@/src/app/(dashboard)/projects/[id]/sample-types/loader";

type ImportSampleTypesModalProps = {
  projectId: string;
  onClose: () => void;
  onImported: () => void;
};

// Picks from the ready-made sample types for the project's diseases. Mount it
// only while open, so every opening starts from a fresh list.
export default function ImportSampleTypesModal({
  projectId,
  onClose,
  onImported,
}: ImportSampleTypesModalProps) {
  const [options, setOptions] = useState<SampleTypeImportOption[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>("");
  const [importing, setImporting] = useState<boolean>(false);

  useEffect(() => {
    let ignore = false;
    getSampleTypeImportOptionsApi(projectId)
      .then((res) => {
        if (!ignore) setOptions(res.data ?? []);
      })
      .catch((e: Error) => {
        if (!ignore) setError(e.message);
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });
    return () => {
      ignore = true;
    };
  }, [projectId]);

  const available = options.filter((o) => !o.added).map((o) => o.name);
  const allSelected =
    available.length > 0 && selected.length === available.length;
  const groups = [...new Set(options.map((o) => o.surveillanceType))];

  const toggle = (name: string) =>
    setSelected((prev) =>
      prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name],
    );

  const handleImport = async () => {
    try {
      setImporting(true);
      const res = await importSampleTypesApi(projectId, selected);
      const count = res.data?.length ?? 0;
      toast.success(`${count} sample type${count === 1 ? "" : "s"} imported`);
      onImported();
      onClose();
    } catch (e: unknown) {
      toast.error((e as Error)?.message || "Something went wrong");
    } finally {
      setImporting(false);
    }
  };

  return (
    <CustomModal isOpen>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-sample-types-title"
        className="flex max-h-[85vh] w-full max-w-lg flex-col rounded-lg bg-white shadow-xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-grey-20 p-6 pb-4">
          <div className="flex flex-col gap-1">
            <h3
              id="import-sample-types-title"
              className="text-lg font-semibold text-grey-80"
            >
              Import Sample Types
            </h3>
            <p className="text-sm text-grey-60">
              Ready-made sample types for this project&apos;s diseases. You can
              edit them after importing.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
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

        {loading ? (
          <div className="flex justify-center py-12">
            <Loader />
          </div>
        ) : error || options.length === 0 ? (
          <p className="px-6 py-12 text-center text-sm text-grey-60">
            {error || "No ready-made sample types for this project's diseases."}
          </p>
        ) : (
          <>
            <label
              className={`flex items-center gap-3 border-b border-grey-20 px-6 py-3 text-sm font-medium text-grey-80 ${
                available.length ? "cursor-pointer" : "opacity-60"
              }`}
            >
              <input
                type="checkbox"
                className="h-4 w-4 accent-blue-40"
                checked={allSelected}
                disabled={!available.length}
                onChange={() => setSelected(allSelected ? [] : available)}
              />
              {available.length
                ? `Select all (${available.length})`
                : "This project already has all of them"}
            </label>

            <div className="min-h-0 flex-1 overflow-y-auto px-6 py-2">
              {groups.map((group) => (
                <fieldset key={group} className="py-2">
                  <legend className="text-xs font-semibold uppercase tracking-wide text-grey-60">
                    {group}
                  </legend>
                  {options
                    .filter((o) => o.surveillanceType === group)
                    .map((o) => (
                      <label
                        key={o.name}
                        className={`flex items-center gap-3 rounded px-2 py-2 text-sm text-grey-80 ${
                          o.added
                            ? "opacity-60"
                            : "cursor-pointer hover:bg-grey-10"
                        }`}
                      >
                        <input
                          type="checkbox"
                          className="h-4 w-4 accent-blue-40"
                          checked={o.added || selected.includes(o.name)}
                          disabled={o.added}
                          onChange={() => toggle(o.name)}
                        />
                        <span className="text-xl" aria-hidden="true">
                          {o.emojiIcon}
                        </span>
                        <span className="flex-1 font-medium">{o.name}</span>
                        {o.added ? (
                          <span className="text-xs text-grey-60">
                            Already added
                          </span>
                        ) : (
                          <span className="flex gap-1">
                            {o.diseaseShortNames.map((d) => (
                              <span
                                key={d}
                                className="rounded-full bg-blue-10 px-2 py-0.5 text-xs text-blue-40"
                              >
                                {d}
                              </span>
                            ))}
                          </span>
                        )}
                      </label>
                    ))}
                </fieldset>
              ))}
            </div>
          </>
        )}

        <div className="flex justify-end gap-3 border-t border-grey-20 p-4 px-6">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-4 py-2.5 text-sm font-medium text-grey-70 hover:bg-grey-10"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleImport}
            disabled={importing || selected.length === 0}
            className="inline-flex items-center justify-center rounded-lg bg-blue-40 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-primary-700 disabled:cursor-not-allowed disabled:bg-grey-40 disabled:hover:bg-grey-40"
          >
            {importing
              ? "Importing..."
              : selected.length
                ? `Import (${selected.length})`
                : "Import"}
          </button>
        </div>
      </div>
    </CustomModal>
  );
}
