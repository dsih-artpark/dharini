/**
 * Tells whether two FASTQ files are the R1 and R2 of one sample, from their
 * first read. Runs in the browser: only the start of each file is read, and
 * nothing is sent anywhere.
 */
import { textStream } from "./fasta-file-scan";

export type Mate = 1 | 2;

/** What a FASTQ file's first line says. */
export type FastqHead = {
  /** The first read's name, the same in both files of a pair; null if unread. */
  readName: string | null;
  /** Whether the file says it holds the first or the second reads. */
  mate: Mate | null;
};

export type PairVerdict =
  /** Read names match and the files are in the right boxes. */
  | "match"
  /** Nothing is wrong, but nothing proves they are a pair either. */
  | "unconfirmed"
  | "same-file"
  | "both-r1"
  | "both-r2"
  | "different-samples"
  | "swapped";

/** What the user is told; a pair with one of these can't be run. */
export const PAIR_PROBLEMS: Partial<Record<PairVerdict, string>> = {
  "same-file": "The same file is in both boxes. Replace one of them.",
  "both-r1":
    "Both files are R1 files. Replace the one in the R2 box with the R2 file.",
  "both-r2":
    "Both files are R2 files. Replace the one in the R1 box with the R1 file.",
  "different-samples":
    "These files are not from the same sample: their reads have different names.",
  swapped: "These files are swapped: the R2 file is in the R1 box.",
};

/** A first line longer than this isn't a read name. */
const LINE_LIMIT = 4096;
const UNREAD: FastqHead = { readName: null, mate: null };
const toMate = (digit?: string): Mate | null =>
  digit === "1" ? 1 : digit === "2" ? 2 : null;

/**
 * "@A01644:190:…:1000 2:N:0:CCAC" → that name, mate 2. Older files end the
 * name, or the word after it, in "/1" or "/2" instead.
 */
export function parseFastqHeader(line: string): FastqHead {
  if (!line.startsWith("@")) return UNREAD;
  const [name = "", next = ""] = line.slice(1).trim().split(/\s+/);
  if (!name) return UNREAD;
  const mate =
    /^([12]):[YN]:/.exec(next) ??
    /\/([12])$/.exec(name) ??
    /\/([12])$/.exec(next);
  return { readName: name.replace(/\/[12]$/, ""), mate: toMate(mate?.[1]) };
}

export async function readFastqHead(file: File): Promise<FastqHead> {
  const stream = textStream(file);
  if (!stream) return UNREAD;
  const reader = stream.getReader();
  let line = "";
  try {
    while (line.length < LINE_LIMIT) {
      const { value, done } = await reader.read();
      if (done) break;
      line += value;
      const end = line.search(/[\r\n]/);
      if (end !== -1) return parseFastqHeader(line.slice(0, end));
    }
    return UNREAD;
  } catch {
    return UNREAD;
  } finally {
    reader.cancel().catch(() => {});
  }
}

/** "S1_R2_001.fastq.gz" → 2. */
export function mateFromFileName(fileName: string): Mate | null {
  return toMate(/[_.-]R([12])(?:_\d{3})?(?:\.[a-z]+)+$/i.exec(fileName)?.[1]);
}

/**
 * "717-scab_S42_L001_R1_001" → "717-scab": the sample number, lane, read and
 * part that Illumina adds to the sample's name. Without an R1 or R2 the name
 * is left as it is.
 */
export function withoutIlluminaEnding(fileStem: string): string {
  const name = fileStem.replace(
    /(?:_S\d+)?(?:_L\d{3})?[_.-]R[12](?:_\d{3})?$/i,
    "",
  );
  return name || fileStem;
}

/** What the file itself says wins over its name. */
export function comparePair(
  r1: { file: File; head: FastqHead },
  r2: { file: File; head: FastqHead },
): PairVerdict {
  if (
    r1.file.name === r2.file.name &&
    r1.file.size === r2.file.size &&
    r1.file.lastModified === r2.file.lastModified
  )
    return "same-file";

  let mate1 = r1.head.mate;
  let mate2 = r2.head.mate;
  const name1 = r1.head.readName;
  const name2 = r2.head.readName;
  let sameName = name1 !== null && name1 === name2;
  if (name1 && name2 && !sameName) {
    // Public databases can write a pair as "SRR1.7.1" and "SRR1.7.2".
    const end1 = /^(.+[._])([12])$/.exec(name1);
    const end2 = /^(.+[._])([12])$/.exec(name2);
    if (end1 && end2 && end1[1] === end2[1]) {
      sameName = true;
      mate1 ??= toMate(end1[2]);
      mate2 ??= toMate(end2[2]);
    }
  }
  mate1 ??= mateFromFileName(r1.file.name);
  mate2 ??= mateFromFileName(r2.file.name);

  if (mate1 && mate1 === mate2) return mate1 === 1 ? "both-r1" : "both-r2";
  if (name1 && name2 && !sameName) return "different-samples";
  if (mate1 === 2 || mate2 === 1) return "swapped";
  return sameName && (mate1 || mate2) ? "match" : "unconfirmed";
}
