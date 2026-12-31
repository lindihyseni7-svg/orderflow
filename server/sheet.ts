import { strToU8, unzipSync, zipSync, strFromU8 } from "fflate";
import { XMLParser } from "fast-xml-parser";

const limits = { rows: 20_001, columns: 40, bytes: 40_000_000 };
const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@", removeNSPrefix: true, parseTagValue: false, parseAttributeValue: false, isArray: (name) => ["row", "c", "si", "r", "sheet", "xf", "numFmt", "Relationship"].includes(name) });
type Text = string | { "#text"?: string } | undefined;
const textOf = (node: Text) => (typeof node === "string" ? node : (node?.["#text"] ?? ""));
const columnOf = (name: string) => [...name.replace(/\d/g, "")].reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0) - 1;
const letterOf = (index: number): string => (index >= 26 ? letterOf(Math.floor(index / 26) - 1) : "") + String.fromCharCode(65 + (index % 26));
const unescape = (text: string) => text.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

/** The first sheet of an .xlsx file, as rows of text. Dates are days since 1900 in there, so the format of a cell is needed too. */
export function readSheet(bytes: Uint8Array): string[][] {
  let size = 0;
  const files = unzipSync(bytes, { filter: ({ name, originalSize }) => { if (!/^xl\/(workbook|sharedStrings|styles|worksheets\/[^/]+|_rels\/workbook)\.xml(\.rels)?$/.test(name)) return false; size += originalSize; if (size > limits.bytes) throw new Error("SIZE"); return true; } });
  const open = (name: string) => (files[name] ? parser.parse(strFromU8(files[name])) : undefined);
  const book = open("xl/workbook.xml"), links = open("xl/_rels/workbook.xml.rels");
  if (!book) throw new Error("SHEET");
  const id = book.workbook.sheets.sheet[0]["@id"], target: string = links?.Relationships.Relationship.find((one: Record<string, string>) => one["@Id"] === id)?.["@Target"] ?? "worksheets/sheet1.xml";
  const sheet = open(`xl/${target.replace(/^\/?(xl\/)?/, "")}`), styles = open("xl/styles.xml")?.styleSheet;
  const strings: string[] = (open("xl/sharedStrings.xml")?.sst?.si ?? []).map((one: { t?: Text; r?: { t: Text }[] }) => (one.r ? one.r.map(({ t }) => textOf(t)).join("") : textOf(one.t)));
  const own = new Map<string, string>((styles?.numFmts?.numFmt ?? []).map((one: Record<string, string>) => [one["@numFmtId"], one["@formatCode"]]));
  const isDate = (style: string | undefined) => { const format = styles?.cellXfs?.xf[Number(style ?? 0)]?.["@numFmtId"]; const code = Number(format); return (code >= 14 && code <= 17) || code === 22 || /[dy]/i.test((own.get(format) ?? "").replace(/"[^"]*"|\[[^\]]*\]/g, "")); };
  const rows: string[][] = [];
  for (const row of sheet?.worksheet?.sheetData?.row ?? []) {
    const at = Number(row["@r"] ?? rows.length + 1) - 1;
    if (at >= limits.rows) break;
    while (rows.length <= at) rows.push([]);
    for (const [index, one] of (row.c ?? []).entries()) {
      const column = one["@r"] ? columnOf(one["@r"]) : index;
      if (column >= limits.columns) continue;
      const value = textOf(one.v);
      let text = one["@t"] === "s" ? (strings[Number(value)] ?? "") : one["@t"] === "inlineStr" ? textOf(one.is?.t) : value;
      if (!one["@t"] || one["@t"] === "n") { if (value && isDate(one["@s"])) text = new Date(Math.round((Number(value) - 25569) * 86_400_000)).toISOString().slice(0, 10); else if (/\.\d{5,}|e/i.test(value)) text = String(Math.round(Number(value) * 10_000) / 10_000); }
      rows[at]![column] = unescape(text).trim();
    }
  }
  return rows.map((row) => Array.from(row, (value) => value ?? ""));
}

const escape = (text: string) => text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export type Cell = string | number | null;
/** A small .xlsx file with a bold first row. Texts stay texts, so nothing in them can run as a formula. */
export function writeSheet(sheets: { name: string; rows: Cell[][] }[]): Uint8Array {
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', main = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"', rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const file = (rows: Cell[][]) => {
    const widths = (rows[0] ?? []).map((_, column) => Math.min(48, Math.max(10, ...rows.slice(0, 200).map((row) => String(row[column] ?? "").length + 2))));
    return `${head}<worksheet ${main}><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`).join("")}</cols><sheetData>${rows.map((row, y) => `<row r="${y + 1}">${row.map((value, x) => { const place = `${letterOf(x)}${y + 1}`; return value === null || value === "" ? "" : typeof value === "number" ? `<c r="${place}" s="2"><v>${value}</v></c>` : `<c r="${place}" t="inlineStr"${y === 0 ? ' s="1"' : ""}><is><t xml:space="preserve">${escape(value)}</t></is></c>`; }).join("")}</row>`).join("")}</sheetData></worksheet>`;
  };
  return zipSync(Object.fromEntries(Object.entries({
    "[Content_Types].xml": `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, index) => `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`,
    "_rels/.rels": `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `${head}<workbook ${main} xmlns:r="${rel}"><sheets>${sheets.map(({ name }, index) => `<sheet name="${escape(name).slice(0, 31)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`).join("")}</sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, index) => `<Relationship Id="rId${index + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="${rel}/styles" Target="styles.xml"/></Relationships>`,
    "xl/styles.xml": `${head}<styleSheet ${main}><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf xfId="0"/><xf xfId="0" fontId="1" applyFont="1"/><xf xfId="0" numFmtId="4" applyNumberFormat="1"/></cellXfs></styleSheet>`,
    ...Object.fromEntries(sheets.map(({ rows }, index) => [`xl/worksheets/sheet${index + 1}.xml`, file(rows)])),
  }).map(([name, text]) => [name, strToU8(text)])));
}
