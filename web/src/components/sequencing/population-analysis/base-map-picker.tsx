"use client";

import { useEffect, useRef, useState } from "react";
import { Layers } from "lucide-react";
import {
  BASE_MAPS,
  type BaseMapKey,
} from "@/src/app/(dashboard)/geolens/types";

const FOCUS_RING =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-40 focus-visible:ring-offset-1";

/** The layers icon on the map: opens the same base maps Geolens offers. */
export default function BaseMapPicker({
  value,
  onChange,
}: {
  value: BaseMapKey;
  onChange: (value: BaseMapKey) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  // A press anywhere else, or Escape, closes the list.
  useEffect(() => {
    if (!isOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!wrapper.current?.contains(e.target as Node)) setIsOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setIsOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [isOpen]);

  return (
    <div
      ref={wrapper}
      className="absolute right-2.5 top-2.5 z-[1000] flex flex-col items-end gap-2"
    >
      <button
        ref={button}
        type="button"
        aria-label="Map layers"
        title="Map layers"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((open) => !open)}
        className={`grid h-9 w-9 place-items-center rounded-md border border-grey-20 bg-white shadow-md transition-colors hover:bg-grey-10 ${
          isOpen ? "text-blue-40" : "text-grey-80"
        } ${FOCUS_RING}`}
      >
        <Layers className="h-5 w-5" aria-hidden="true" />
      </button>
      {isOpen && (
        <fieldset className="w-52 rounded-lg border border-grey-20 bg-white p-2 shadow-lg">
          <legend className="sr-only">Base map</legend>
          {BASE_MAPS.map((map) => (
            <label
              key={map.value}
              className={`flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 ${
                map.value === value ? "bg-blue-10" : "hover:bg-grey-10"
              }`}
            >
              <input
                type="radio"
                name="population-base-map"
                checked={map.value === value}
                onChange={() => onChange(map.value)}
                className="h-4 w-4 shrink-0 accent-blue-40"
              />
              <span className="text-[13px] font-semibold text-grey-80">
                {map.label}
                <span className="block text-[11px] font-normal text-grey-70">
                  {map.hint}
                </span>
              </span>
            </label>
          ))}
        </fieldset>
      )}
    </div>
  );
}
