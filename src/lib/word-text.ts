// Legacy .doc piece-table reader. The compound-file container is handled by cfb.
import * as CFB from "cfb";

export function extractLegacyWord(buffer: ArrayBuffer): string {
  const container = CFB.read(new Uint8Array(buffer), { type: "array" });
  const word = CFB.find(container, "WordDocument")?.content;
  if (!word) throw new Error("Couldn't read that Word file. Please save it as DOCX or PDF.");
  const bytes = new Uint8Array(word);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 34 || view.getUint16(0, true) !== 0xa5ec || (view.getUint16(10, true) & 0x0100)) throw new Error("This Word file is encrypted or unsupported. Please use DOCX or PDF.");
  const tableName = view.getUint16(10, true) & 0x0200 ? "1Table" : "0Table";
  const tableContent = CFB.find(container, tableName)?.content;
  if (!tableContent) throw new Error("Couldn't read that Word file. Please use DOCX or PDF.");
  let offset = 32;
  const csw = view.getUint16(offset, true); offset += 2 + csw * 2;
  const cslw = view.getUint16(offset, true); offset += 2 + cslw * 4;
  const pairs = view.getUint16(offset, true); offset += 2;
  if (pairs <= 33 || offset + 34 * 8 > bytes.length) throw new Error("This older Word format isn't supported. Please use DOCX or PDF.");
  const start = view.getUint32(offset + 33 * 8, true);
  const length = view.getUint32(offset + 33 * 8 + 4, true);
  const table = new Uint8Array(tableContent);
  const tv = new DataView(table.buffer, table.byteOffset, table.byteLength);
  let pos = start;
  const end = Math.min(table.length, start + length);
  while (pos < end && table[pos] === 1) pos += 3 + tv.getUint16(pos + 1, true);
  if (pos + 5 > end || table[pos] !== 2) throw new Error("Couldn't read the Word text. Please use DOCX or PDF.");
  const pieceLength = tv.getUint32(pos + 1, true); pos += 5;
  const count = (pieceLength - 4) / 12;
  if (!Number.isInteger(count) || count < 0 || pos + pieceLength > end) throw new Error("The Word file is damaged. Please use DOCX or PDF.");
  const parts: string[] = [];
  for (let i = 0; i < count; i++) {
    const characters = tv.getUint32(pos + (i + 1) * 4, true) - tv.getUint32(pos + i * 4, true);
    const fc = tv.getUint32(pos + (count + 1) * 4 + i * 8 + 2, true);
    const compressed = Boolean(fc & 0x40000000);
    const location = (fc & 0x3fffffff) / (compressed ? 2 : 1);
    if (location + characters * (compressed ? 1 : 2) > bytes.length) continue;
    parts.push(new TextDecoder(compressed ? "windows-1252" : "utf-16le").decode(bytes.slice(location, location + characters * (compressed ? 1 : 2))));
  }
  return parts.join("").replace(/[\r\x07]/g, "\n").replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "").trim();
}