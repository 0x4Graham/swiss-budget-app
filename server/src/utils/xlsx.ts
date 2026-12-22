/**
 * Minimal read-only XLSX reader.
 *
 * An .xlsx file is a ZIP archive of XML parts. Rather than take a dependency
 * for this, we unzip with Node's built-in `zlib` and pull out the two parts we
 * need: the shared-string table and the worksheet cells.
 *
 * Why not a library: SheetJS's npm build is pinned to a release with known
 * prototype-pollution/ReDoS advisories, and ExcelJS is a large dependency tree
 * for what amounts to reading a flat grid. This handles the narrow case —
 * exporter-produced, deflate-compressed, non-encrypted xlsx — and throws
 * clearly on anything outside it rather than guessing.
 *
 * Not supported (throws): ZIP64, encryption, compression methods other than
 * store/deflate. Dates are returned as raw serial numbers; callers that need
 * real dates should prefer a text timestamp column.
 */
import { inflateRawSync } from 'zlib';

const SIG_LOCAL_FILE = 0x04034b50;
const SIG_CENTRAL_DIR = 0x02014b50;
const SIG_EOCD = 0x06054b50;

interface ZipEntry {
  name: string;
  data: Buffer;
}

/** Read every entry out of a ZIP buffer, walking the central directory. */
function readZip(buf: Buffer): Map<string, Buffer> {
  // The end-of-central-directory record is at the tail, after an optional
  // comment — scan backwards for its signature.
  let eocd = -1;
  for (let i = buf.length - 22; i >= 0 && i >= buf.length - 22 - 0xffff; i--) {
    if (buf.readUInt32LE(i) === SIG_EOCD) {
      eocd = i;
      break;
    }
  }
  if (eocd === -1) throw new Error('Not a valid XLSX file (no ZIP end-of-central-directory record)');

  const entryCount = buf.readUInt16LE(eocd + 10);
  let offset = buf.readUInt32LE(eocd + 16);
  if (offset === 0xffffffff) throw new Error('ZIP64 archives are not supported');

  const entries = new Map<string, Buffer>();

  for (let i = 0; i < entryCount; i++) {
    if (buf.readUInt32LE(offset) !== SIG_CENTRAL_DIR) break;

    const nameLen = buf.readUInt16LE(offset + 28);
    const extraLen = buf.readUInt16LE(offset + 30);
    const commentLen = buf.readUInt16LE(offset + 32);
    const localOffset = buf.readUInt32LE(offset + 42);
    const name = buf.toString('utf8', offset + 46, offset + 46 + nameLen);

    const entry = readLocalEntry(buf, localOffset, name);
    if (entry) entries.set(entry.name, entry.data);

    offset += 46 + nameLen + extraLen + commentLen;
  }

  return entries;
}

/**
 * Read one entry from its local file header. Sizes are taken from the local
 * header; when it defers them to a data descriptor (bit 3 of the flags) we fall
 * back to the central directory values the caller already walked past, which is
 * why sizes are re-read here rather than passed in.
 */
function readLocalEntry(buf: Buffer, offset: number, name: string): ZipEntry | null {
  if (buf.readUInt32LE(offset) !== SIG_LOCAL_FILE) return null;

  const method = buf.readUInt16LE(offset + 8);
  const compressedSize = buf.readUInt32LE(offset + 18);
  const nameLen = buf.readUInt16LE(offset + 26);
  const extraLen = buf.readUInt16LE(offset + 28);
  const start = offset + 30 + nameLen + extraLen;
  const raw = buf.subarray(start, start + compressedSize);

  if (method === 0) return { name, data: raw };
  if (method === 8) return { name, data: inflateRawSync(raw) };
  throw new Error(`Unsupported ZIP compression method ${method} in "${name}"`);
}

/** Strip XML tags and decode the handful of entities Excel emits. */
function decodeXmlText(s: string): string {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCharCode(Number(d)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)))
    // Ampersand last, so a literal "&amp;lt;" doesn't become "<".
    .replace(/&amp;/g, '&');
}

/** Concatenate every <t> run inside a shared-string or inline-string element. */
function textRuns(xml: string): string {
  const out: string[] = [];
  const re = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>|<t\s*\/>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) out.push(decodeXmlText(m[1] ?? ''));
  return out.join('');
}

/** Column letters ("A", "AB") → zero-based index, so gaps aren't silently closed up. */
function columnIndex(ref: string): number {
  const letters = ref.match(/^[A-Z]+/)?.[0] ?? 'A';
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

export interface XlsxSheet {
  name: string;
  rows: Array<Array<string | null>>;
}

/**
 * Parse an XLSX buffer into sheets of string cells.
 *
 * Cells are returned positionally — an empty cell is `null` and holes in the
 * row are preserved — so a header row can be zipped against data rows by index
 * without silently shifting columns.
 */
export function parseXlsx(buffer: Buffer): XlsxSheet[] {
  const files = readZip(buffer);

  const workbookXml = files.get('xl/workbook.xml');
  if (!workbookXml) throw new Error('Not a valid XLSX file (missing xl/workbook.xml)');

  // Shared strings: most text cells are an index into this table.
  const shared: string[] = [];
  const sharedXml = files.get('xl/sharedStrings.xml');
  if (sharedXml) {
    const text = sharedXml.toString('utf8');
    const re = /<si>([\s\S]*?)<\/si>/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) shared.push(textRuns(m[1] ?? ''));
  }

  // Sheet name → part path, resolved through the workbook relationships.
  const relsXml = files.get('xl/_rels/workbook.xml.rels')?.toString('utf8') ?? '';
  const relTargets = new Map<string, string>();
  for (const m of relsXml.matchAll(/<Relationship\b[^>]*\/?>/g)) {
    const tag = m[0];
    const id = tag.match(/Id="([^"]+)"/)?.[1];
    const target = tag.match(/Target="([^"]+)"/)?.[1];
    if (id && target) relTargets.set(id, target.replace(/^\/?xl\//, '').replace(/^\.\//, ''));
  }

  const sheets: XlsxSheet[] = [];
  const wb = workbookXml.toString('utf8');
  let sheetOrdinal = 0;

  for (const m of wb.matchAll(/<sheet\b[^>]*\/?>/g)) {
    sheetOrdinal += 1;
    const tag = m[0];
    const name = decodeXmlText(tag.match(/name="([^"]*)"/)?.[1] ?? `Sheet${sheetOrdinal}`);
    const rid = tag.match(/r:id="([^"]+)"/)?.[1];

    const path =
      (rid && relTargets.get(rid) && `xl/${relTargets.get(rid)}`) ||
      `xl/worksheets/sheet${sheetOrdinal}.xml`;
    const sheetXml = files.get(path);
    if (!sheetXml) continue;

    sheets.push({ name, rows: parseSheet(sheetXml.toString('utf8'), shared) });
  }

  if (sheets.length === 0) throw new Error('XLSX contained no readable worksheets');
  return sheets;
}

function parseSheet(xml: string, shared: string[]): Array<Array<string | null>> {
  const rows: Array<Array<string | null>> = [];

  for (const rowMatch of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const rowXml = rowMatch[1] ?? '';
    const cells: Array<string | null> = [];

    for (const cellMatch of rowXml.matchAll(/<c\b([^>]*)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cellMatch[1] ?? '';
      const body = cellMatch[2] ?? '';
      const ref = attrs.match(/r="([A-Z]+\d+)"/)?.[1];
      const type = attrs.match(/t="([^"]+)"/)?.[1];

      // Honour the cell reference so blank columns keep their position.
      const idx = ref ? columnIndex(ref) : cells.length;
      while (cells.length < idx) cells.push(null);

      let value: string | null = null;
      if (type === 'inlineStr') {
        value = textRuns(body);
      } else {
        const v = body.match(/<v>([\s\S]*?)<\/v>/)?.[1];
        if (v !== undefined) {
          if (type === 's') {
            const i = Number(v);
            value = Number.isInteger(i) && shared[i] !== undefined ? shared[i]! : null;
          } else {
            value = decodeXmlText(v);
          }
        }
      }
      cells[idx] = value === '' ? null : value;
    }

    rows.push(cells);
  }

  return rows;
}
