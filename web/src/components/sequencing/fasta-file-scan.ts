/**
 * Reads what a FASTA file says about itself, in the browser, before it is
 * uploaded: the ID on its first header line and how many sequences it holds.
 * The file is streamed, never loaded whole, and nothing is sent anywhere.
 */

export type FastaScan =
  | {
      ok: true;
      /** The first word of the first ">" line, or null if it couldn't be read. */
      headerId: string | null;
      /** How many ">" lines; null when the file is too large to count or couldn't be read. */
      sequenceCount: number | null;
    }
  | { ok: false; reason: string };

/** Counting stops after this many characters; the ID is long known by then. */
const COUNT_LIMIT = 64 * 1024 * 1024;
/** Only the first word of the header is needed. */
const HEADER_LIMIT = 1024;

const NOT_READ: FastaScan = { ok: true, headerId: null, sequenceCount: null };
const EMPTY: FastaScan = { ok: false, reason: "The file is empty." };
const NOT_FASTA: FastaScan = {
  ok: false,
  reason:
    'It doesn\'t look like a FASTA file: the first line should start with ">".',
};

const isGzip = (file: File) => file.name.toLowerCase().endsWith(".gz");

/** The file's text as it is read, unzipped if needed; null if it can't be. */
export function textStream(file: File): ReadableStream<string> | null {
  // Older browsers can't unzip in the page; the file name is used instead.
  if (isGzip(file) && typeof DecompressionStream === "undefined") return null;
  if (typeof TextDecoderStream === "undefined") return null;
  const bytes = file.stream();
  const raw = isGzip(file)
    ? bytes.pipeThrough(new DecompressionStream("gzip"))
    : bytes;
  return raw.pipeThrough(new TextDecoderStream());
}

/** ">PP488413.1 Lumpy skin disease virus…" → "PP488413.1". */
const idFromHeader = (line: string) =>
  line.slice(1).trim().split(/\s+/)[0] || null;

export async function scanFastaFile(file: File): Promise<FastaScan> {
  if (file.size === 0) return EMPTY;
  const stream = textStream(file);
  if (!stream) return NOT_READ;

  const reader = stream.getReader();
  // The first line, which can arrive split across chunks.
  let head = "";
  let headDone = false;
  let count = 0;
  let endsWithNewline = false;
  let read = 0;

  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      read += value.length;
      let chunk = value;

      if (!headDone) {
        // Blank lines may come before the first header.
        if (!head) chunk = chunk.replace(/^[\r\n]+/, "");
        if (chunk && !head && chunk[0] !== ">") {
          await reader.cancel();
          return NOT_FASTA;
        }
        const end = chunk.search(/[\r\n]/);
        if (end === -1) {
          if (head.length < HEADER_LIMIT) head += chunk;
          chunk = "";
        } else {
          head += chunk.slice(0, end);
          headDone = true;
          count = 1;
          chunk = chunk.slice(end);
        }
      }

      if (headDone && chunk) {
        if (endsWithNewline && chunk[0] === ">") count += 1;
        for (
          let at = chunk.indexOf("\n>");
          at !== -1;
          at = chunk.indexOf("\n>", at + 2)
        )
          count += 1;
        endsWithNewline = chunk.endsWith("\n");
      }

      if (read > COUNT_LIMIT) {
        await reader.cancel();
        return {
          ok: true,
          headerId: head ? idFromHeader(head) : null,
          sequenceCount: null,
        };
      }
    }
  } catch {
    reader.cancel().catch(() => {});
    return isGzip(file)
      ? { ok: false, reason: "It couldn't be unzipped." }
      : NOT_READ;
  }

  if (!head) return EMPTY;
  // A file that is a single header line with no line break after it.
  return {
    ok: true,
    headerId: idFromHeader(head),
    sequenceCount: headDone ? count : 1,
  };
}

/**
 * Names that assembly and consensus tools give their sequences. They say
 * nothing about the sample, so the file name is used instead. Only short
 * numbers count: some platform sample IDs are long numbers.
 */
const TOOL_NAME =
  /^(node_\d|contig|ctg\d|scaffold|utg\d|tig\d|k\d+_\d|edge_\d|unitig|consensus|seq(uence)?\d*$|\d{1,3}$)/i;

/**
 * RefSeq reference genomes (NC_003027.1, NZ_CP012345.1). A consensus built
 * against the reference often keeps its name, in every file.
 */
const REFERENCE_ACCESSION = /^(AC|NC|NG|NT|NW|NZ)_[A-Z]*\d+(\.\d+)?$/i;

/** The header ID, if it can be taken as the sample's ID. */
export function usableHeaderId(headerId: string | null): string | null {
  const id = headerId?.trim();
  if (!id) return null;
  if (TOOL_NAME.test(id) || REFERENCE_ACCESSION.test(id)) return null;
  return id;
}
