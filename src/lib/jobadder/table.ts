// Reads a JobAdder Candidates export (CSV or XLSX) into rows of cells, in the browser.
// No libraries and no network: XLSX is a zip of XML, unzipped with the platform's
// DecompressionStream and read with DOMParser.
//
// Privacy: every error thrown here has fixed wording and never includes file
// content, because uncaught errors are reported to the hosting platform.

export class ImportFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ImportFileError";
  }
}

export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_ROWS = 20_000;

/** File bytes, with a FileReader fallback for older environments. */
export async function readFileBytes(file: Blob): Promise<Uint8Array> {
  if (file.size > MAX_FILE_BYTES) throw new ImportFileError("This file is over 10 MB. Export only the candidates you need and try again.");
  if (typeof file.arrayBuffer === "function") return new Uint8Array(await file.arrayBuffer());
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(new Uint8Array(r.result as ArrayBuffer));
    r.onerror = () => reject(new ImportFileError("Couldn't read the file."));
    r.readAsArrayBuffer(file);
  });
}

/** RFC 4180 CSV: quoted fields, doubled quotes, commas and newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const s = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!;
    if (quoted) {
      if (ch === '"') {
        if (s[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && s[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      if (rows.length > MAX_ROWS + 1) throw new ImportFileError("This file has more than 20,000 rows.");
    } else cell += ch;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

// ---- Minimal zip reader (stored and deflated entries) ----

interface ZipEntry {
  name: string;
  method: number;
  compressedSize: number;
  localOffset: number;
}

function u16(b: Uint8Array, o: number) {
  return b[o]! | (b[o + 1]! << 8);
}
function u32(b: Uint8Array, o: number) {
  return (b[o]! | (b[o + 1]! << 8) | (b[o + 2]! << 16) | (b[o + 3]! << 24)) >>> 0;
}

function zipEntries(b: Uint8Array): ZipEntry[] {
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65_557); i--) {
    if (u32(b, i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new ImportFileError("This doesn't look like an Excel (.xlsx) file.");
  const count = u16(b, eocd + 10);
  let p = u32(b, eocd + 16);
  const out: ZipEntry[] = [];
  const dec = new TextDecoder();
  for (let i = 0; i < count; i++) {
    if (u32(b, p) !== 0x02014b50) throw new ImportFileError("This Excel file looks damaged.");
    const method = u16(b, p + 10);
    const compressedSize = u32(b, p + 20);
    const nameLen = u16(b, p + 28);
    const extraLen = u16(b, p + 30);
    const commentLen = u16(b, p + 32);
    const localOffset = u32(b, p + 42);
    out.push({ name: dec.decode(b.subarray(p + 46, p + 46 + nameLen)), method, compressedSize, localOffset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") throw new ImportFileError("This browser can't open Excel files. Save the export as CSV and try again.");
  const bytes = new Uint8Array(data);
  const source = new ReadableStream<BufferSource>({
    start(c) {
      c.enqueue(bytes);
      c.close();
    },
  });
  const stream = source.pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function zipRead(b: Uint8Array, e: ZipEntry): Promise<string> {
  const p = e.localOffset;
  if (u32(b, p) !== 0x04034b50) throw new ImportFileError("This Excel file looks damaged.");
  const start = p + 30 + u16(b, p + 26) + u16(b, p + 28);
  const raw = b.subarray(start, start + e.compressedSize);
  const bytes = e.method === 0 ? raw : e.method === 8 ? await inflateRaw(raw) : null;
  if (!bytes) throw new ImportFileError("This Excel file uses a format Shift Matcher can't read. Save it as CSV and try again.");
  return new TextDecoder().decode(bytes);
}

const byLocal = (doc: Document | Element, name: string) => Array.from(doc.getElementsByTagNameNS("*", name));

function colIndex(ref: string): number {
  const letters = /^[A-Z]+/.exec(ref)?.[0] ?? "A";
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/** First worksheet of an .xlsx as rows of cell text. */
export async function parseXlsx(bytes: Uint8Array): Promise<string[][]> {
  const entries = zipEntries(bytes);
  const get = (n: string) => entries.find((e) => e.name === n);
  const xml = (s: string) => new DOMParser().parseFromString(s, "application/xml");

  // First sheet via workbook relationships, else sheet1.xml.
  let sheetPath = "xl/worksheets/sheet1.xml";
  const wb = get("xl/workbook.xml");
  const rels = get("xl/_rels/workbook.xml.rels");
  if (wb && rels) {
    const firstSheet = byLocal(xml(await zipRead(bytes, wb)), "sheet")[0];
    const rid = firstSheet?.getAttribute("r:id") ?? firstSheet?.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id");
    const rel = byLocal(xml(await zipRead(bytes, rels)), "Relationship").find((r) => r.getAttribute("Id") === rid);
    const target = rel?.getAttribute("Target");
    if (target) sheetPath = target.startsWith("/") ? target.slice(1) : `xl/${target.replace(/^\.\//, "")}`;
  }
  const sheet = get(sheetPath);
  if (!sheet) throw new ImportFileError("Couldn't find a worksheet in this Excel file.");

  const sharedEntry = get("xl/sharedStrings.xml");
  const shared = sharedEntry
    ? byLocal(xml(await zipRead(bytes, sharedEntry)), "si").map((si) =>
        byLocal(si, "t")
          .map((t) => t.textContent ?? "")
          .join(""),
      )
    : [];

  const rows: string[][] = [];
  for (const r of byLocal(xml(await zipRead(bytes, sheet)), "row")) {
    if (rows.length > MAX_ROWS + 1) throw new ImportFileError("This file has more than 20,000 rows.");
    const row: string[] = [];
    let next = 0;
    for (const c of byLocal(r, "c")) {
      const ref = c.getAttribute("r");
      const idx = ref ? colIndex(ref) : next;
      const t = c.getAttribute("t");
      const v = byLocal(c, "v")[0]?.textContent ?? "";
      let text: string;
      if (t === "s") text = shared[Number(v)] ?? "";
      else if (t === "inlineStr")
        text = byLocal(c, "t")
          .map((x) => x.textContent ?? "")
          .join("");
      else text = v;
      while (row.length < idx) row.push("");
      row[idx] = text;
      next = idx + 1;
    }
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => (c ?? "").trim() !== ""));
}

/** Rows of cells from a .csv or .xlsx file. */
export async function readTable(file: { name: string } & Blob): Promise<string[][]> {
  const bytes = await readFileBytes(file);
  const lower = file.name.toLowerCase();
  if (lower.endsWith(".xlsx")) return parseXlsx(bytes);
  if (lower.endsWith(".csv")) return parseCsv(new TextDecoder().decode(bytes));
  throw new ImportFileError("Upload the JobAdder Candidates export as a .csv or .xlsx file.");
}
