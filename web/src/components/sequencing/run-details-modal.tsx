"use client";

import { X } from "lucide-react";
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";

const TITLE_ID = "run-details-title";

/** A finished run's details: its stages, overview and called variants. */
export default function RunDetailsModal({
  sampleId,
  siteName,
  onClose,
  children,
}: {
  sampleId: string;
  /** Only for a sample that is on the platform. */
  siteName?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Escape closes it, Tab stays inside, and the focus goes back to the
  // button that opened it.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCloseRef.current();
      if (event.key !== "Tab" || !dialogRef.current) return;
      const controls = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          "button:not([disabled]), input, select",
        ),
      );
      const first = controls[0];
      const last = controls[controls.length - 1];
      const current = document.activeElement;
      const isInside = controls.includes(current as HTMLElement);
      if (event.shiftKey ? current === first || !isInside : current === last) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      opener?.focus?.();
    };
  }, []);

  // Rendered on the body: the records table is a size container, which some
  // browsers position `fixed` children against instead of the screen.
  return createPortal(
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/60 p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={TITLE_ID}
        tabIndex={-1}
        className="flex max-h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl outline-none"
      >
        <div className="flex items-center justify-between gap-3 border-b border-grey-20 px-4 py-4 sm:px-6">
          <div className="min-w-0">
            <h2 id={TITLE_ID} className="text-lg font-semibold text-grey-90">
              Run Details
            </h2>
            <p className="truncate text-sm text-grey-70">Sample: {sampleId}</p>
            {siteName && (
              <p className="truncate text-sm text-grey-70">Site: {siteName}</p>
            )}
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-grey-20 bg-white text-grey-70 hover:bg-grey-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-40 focus-visible:ring-offset-2"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <div className="flex flex-col gap-5 overflow-y-auto bg-grey-10 px-4 py-5 sm:px-6">
          {children}
        </div>
      </div>
    </div>,
    document.body,
  );
}
