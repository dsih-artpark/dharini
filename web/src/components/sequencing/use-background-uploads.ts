"use client";

import { useCallback, useRef, useState } from "react";
import { presignSequencingUploadApi } from "@/src/app/(dashboard)/sequencing/loader";
import { uploadViaPresignedUrl } from "@/src/libs/uploadViaPresignedUrl";
import type { FileUploadStatus } from "./submission-file-picker";

/** "held": picked, but not to be uploaded yet (see holdSlot). */
export type UploadSlotStatus = "held" | "uploading" | "done" | "error";
export type UploadSlot = {
  /** This upload; it keeps reporting to its slot after a swap. */
  uploadId: number;
  file: File;
  status: UploadSlotStatus;
  fraction: number;
  key: string | null;
  error: string | null;
};

export function toFileUploadStatus(slot?: UploadSlot): FileUploadStatus {
  if (!slot) return { phase: "idle" };
  if (slot.status === "held") return { phase: "held" };
  if (slot.status === "uploading")
    return { phase: "uploading", fraction: slot.fraction };
  if (slot.status === "done") return { phase: "done" };
  return { phase: "error", message: slot.error || "Upload failed." };
}

/**
 * Direct-to-S3 uploads that start the instant a file is picked, long before
 * the form is submitted. Each file lives in a named slot; picking another
 * file for a slot aborts whatever was still in flight for it.
 */
export function useBackgroundUploads() {
  const [uploadSlots, setUploadSlots] = useState<Record<string, UploadSlot>>(
    {},
  );
  const abortControllersRef = useRef<Record<string, AbortController>>({});
  const nextUploadIdRef = useRef(1);

  const startSlotUpload = useCallback((slotId: string, file: File) => {
    abortControllersRef.current[slotId]?.abort();
    const controller = new AbortController();
    abortControllersRef.current[slotId] = controller;
    const uploadId = nextUploadIdRef.current++;
    // Finds the slot by its upload, because swapSlots can move it.
    const update = (changes: Partial<UploadSlot>) =>
      setUploadSlots((prev) => {
        const at = Object.keys(prev).find((k) => prev[k].uploadId === uploadId);
        return at ? { ...prev, [at]: { ...prev[at], ...changes } } : prev;
      });

    setUploadSlots((prev) => ({
      ...prev,
      [slotId]: {
        uploadId,
        file,
        status: "uploading",
        fraction: 0,
        key: null,
        error: null,
      },
    }));

    (async () => {
      try {
        const presign = await presignSequencingUploadApi(file.name, file.size);
        if (controller.signal.aborted) return;
        if (!presign.data)
          throw new Error("Couldn't get an upload URL. Try again.");
        await uploadViaPresignedUrl(
          file,
          presign.data,
          (fraction) => update({ fraction }),
          controller.signal,
        );
        if (controller.signal.aborted) return;
        update({ status: "done", fraction: 1, key: presign.data.key });
      } catch (error) {
        if (controller.signal.aborted) return; // an intentional swap/removal, not a failure
        update({
          status: "error",
          error: error instanceof Error ? error.message : "Upload failed.",
        });
      }
    })();
  }, []);

  /** Puts a file in a slot without uploading it; startSlotUpload does that later. */
  const holdSlot = useCallback((slotId: string, file: File) => {
    abortControllersRef.current[slotId]?.abort();
    delete abortControllersRef.current[slotId];
    const uploadId = nextUploadIdRef.current++;
    setUploadSlots((prev) => ({
      ...prev,
      [slotId]: {
        uploadId,
        file,
        status: "held",
        fraction: 0,
        key: null,
        error: null,
      },
    }));
  }, []);

  const removeSlot = useCallback((slotId: string) => {
    abortControllersRef.current[slotId]?.abort();
    delete abortControllersRef.current[slotId];
    setUploadSlots((prev) => {
      if (!(slotId in prev)) return prev;
      const next = { ...prev };
      delete next[slotId];
      return next;
    });
  }, []);

  /** Exchanges two slots' files without uploading either of them again. */
  const swapSlots = useCallback((a: string, b: string) => {
    const controllers = abortControllersRef.current;
    [controllers[a], controllers[b]] = [controllers[b], controllers[a]];
    setUploadSlots((prev) =>
      prev[a] && prev[b] ? { ...prev, [a]: prev[b], [b]: prev[a] } : prev,
    );
  }, []);

  /** Abandons every upload and empties every slot. */
  const resetUploads = useCallback(() => {
    Object.values(abortControllersRef.current).forEach((controller) =>
      controller.abort(),
    );
    abortControllersRef.current = {};
    setUploadSlots({});
  }, []);

  return {
    uploadSlots,
    startSlotUpload,
    holdSlot,
    removeSlot,
    swapSlots,
    resetUploads,
  };
}
