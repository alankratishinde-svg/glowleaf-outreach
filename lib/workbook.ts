import ExcelJS from "exceljs";

export type Creator = {
  creator_id: string; name: string; email: string; niche: string;
  standard_fee: number; max_fee: number;
};
export type Invitation = {
  invite_id: string; creator_id: string; campaign: string; deliverables: string;
  post_deadline: string; manager_email: string; position: number;
};
export type FieldError = { sheet: string; row: number | null; column: string | null; problem: string; fix: string };
export type ParseResult =
  | { ok: true; creators: Map<string, Creator>; invitations: Invitation[] }
  | { ok: false; errors: FieldError[]; managerEmails: string[] };

export const CREATOR_HEADERS = ["creator_id", "name", "email", "niche", "standard_fee", "max_fee"] as const;
export const INVITE_HEADERS = ["invite_id", "creator_id", "campaign", "deliverables", "post_deadline", "manager_email"] as const;

const EMAIL_RE = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[a-z]{2,}$/i;
export const isEmail = (s: string) => EMAIL_RE.test(s);

/** Raw cell value flattened to what the user typed; Date objects stay Dates. */
function raw(v: ExcelJS.CellValue): string | number | Date | null {
  if (v === null || v === undefined) return null;
  if (v instanceof Date || typeof v === "number") return v;
  if (typeof v === "string") return v;
  if (typeof v === "boolean") return String(v);
  if (typeof v === "object") {
    if ("result" in v) return raw((v as ExcelJS.CellFormulaValue).result as ExcelJS.CellValue);
    if ("richText" in v) return (v as ExcelJS.CellRichTextValue).richText.map((r) => r.text).join("");
    if ("text" in v) return raw((v as ExcelJS.CellHyperlinkValue).text as ExcelJS.CellValue);
    if ("error" in v) return null;
  }
  return String(v);
}
const text = (v: string | number | Date | null) =>
  v === null ? "" : v instanceof Date ? v.toISOString() : String(v).trim();

/** Calendar date as YYYY-MM-DD with no timezone shift; null when unparseable. */
export function toDate(v: string | number | Date | null): string | null {
  const ymd = (y: number, m: number, d: number) => {
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
    return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  };
  if (v instanceof Date) {
    // exceljs gives date cells as UTC midnight; rounding absorbs float noise in time portion
    const t = new Date(Math.round(v.getTime() / 864e5) * 864e5);
    return ymd(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
  }
  if (typeof v === "number" && v > 0 && v < 2958466) {
    const t = new Date(Math.round((v - 25569) * 864e5));
    return ymd(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
  }
  const m = typeof v === "string" && v.trim().match(/^(\d{4})-(\d{2})-(\d{2})(?:T00:00(?::00(?:\.0+)?)?Z?)?$/);
  return m ? ymd(+m[1], +m[2], +m[3]) : null;
}

/** Whole-rupee fee; null when blank, non-numeric, fractional or negative. */
export function toFee(v: string | number | Date | null): number | null {
  if (v === null || v instanceof Date) return null;
  const s = String(v).replace(/[,₹\s]/g, "").replace(/^INR/i, "");
  if (!/^\d+(\.0+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isSafeInteger(n) ? n : null;
}

export async function parseWorkbook(buf: ArrayBuffer | Buffer): Promise<ParseResult> {
  const errors: FieldError[] = [];
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buf as ArrayBuffer);
  } catch {
    return { ok: false, managerEmails: [], errors: [{ sheet: "(file)", row: null, column: null, problem: "File could not be read as an .xlsx workbook", fix: "Upload the Glowleaf template saved as Excel Workbook (.xlsx)" }] };
  }
  const sheet = (name: string) => wb.worksheets.find((w) => w.name.trim().toLowerCase() === name.toLowerCase());

  function table(name: string, headers: readonly string[]) {
    const ws = sheet(name);
    if (!ws) {
      errors.push({ sheet: name, row: null, column: null, problem: `Worksheet "${name}" is missing`, fix: `Add a worksheet named "${name}" with headers: ${headers.join(", ")}` });
      return null;
    }
    const head = new Map<string, number>();
    ws.getRow(1).eachCell((c, col) => head.set(text(raw(c.value)).toLowerCase(), col));
    const missing = headers.filter((h) => !head.has(h));
    for (const h of missing) errors.push({ sheet: name, row: 1, column: h, problem: `Required header "${h}" is missing`, fix: `Add "${h}" to row 1 of ${name}` });
    if (missing.length) return null;
    const rows: { row: number; v: Record<string, string | number | Date | null> }[] = [];
    for (let r = 2; r <= ws.rowCount; r++) {
      const v: Record<string, string | number | Date | null> = {};
      for (const h of headers) v[h] = raw(ws.getRow(r).getCell(head.get(h)!).value);
      if (headers.some((h) => text(v[h]) !== "")) rows.push({ row: r, v });
    }
    return rows;
  }

  const cRows = table("Creators", CREATOR_HEADERS);
  const iRows = table("Invitations", INVITE_HEADERS);
  const err = (sheet: string, row: number, column: string, problem: string, fix: string) => errors.push({ sheet, row, column, problem, fix });

  const creators = new Map<string, Creator>();
  for (const { row, v } of cRows ?? []) {
    const S = "Creators";
    const id = text(v.creator_id), email = text(v.email), name = text(v.name);
    if (!id) err(S, row, "creator_id", "creator_id is blank", "Enter a unique creator_id, e.g. C001");
    else if (creators.has(id)) err(S, row, "creator_id", `Duplicate creator_id "${id}"`, "Give each creator a unique creator_id");
    if (!name) err(S, row, "name", "name is blank", "Enter the creator's name");
    if (!email) err(S, row, "email", "email is blank", "Enter the creator's email address");
    else if (!isEmail(email)) err(S, row, "email", `"${email}" is not a valid email address`, "Use a full address like name@domain.com");
    const sf = toFee(v.standard_fee), mf = toFee(v.max_fee);
    if (sf === null) err(S, row, "standard_fee", text(v.standard_fee) ? `"${text(v.standard_fee)}" is not a valid whole-rupee fee` : "standard_fee is blank", "Enter a non-negative whole number of rupees, e.g. 10000");
    if (mf === null) err(S, row, "max_fee", text(v.max_fee) ? `"${text(v.max_fee)}" is not a valid whole-rupee fee` : "max_fee is blank", "Enter a non-negative whole number of rupees, e.g. 14000");
    if (sf !== null && mf !== null && mf < sf) err(S, row, "max_fee", `max_fee ${mf} is below standard_fee ${sf}`, "Set max_fee to at least standard_fee");
    if (id && !creators.has(id)) creators.set(id, { creator_id: id, name, email: email.toLowerCase(), niche: text(v.niche), standard_fee: sf ?? 0, max_fee: mf ?? 0 });
  }

  const invitations: Invitation[] = [];
  const seen = new Set<string>();
  if (iRows && iRows.length === 0) errors.push({ sheet: "Invitations", row: null, column: null, problem: "Invitations sheet has no invitation rows", fix: "Add at least one invitation below the header row" });
  for (const { row, v } of iRows ?? []) {
    const S = "Invitations";
    const id = text(v.invite_id), cid = text(v.creator_id), mgr = text(v.manager_email);
    if (!id) err(S, row, "invite_id", "invite_id is blank", "Enter a unique invite_id, e.g. INV-001");
    else if (seen.has(id)) err(S, row, "invite_id", `Duplicate invite_id "${id}"`, "Give each invitation a unique invite_id");
    if (!cid) err(S, row, "creator_id", "creator_id is blank", "Enter a creator_id from the Creators sheet");
    else if (cRows && !creators.has(cid)) err(S, row, "creator_id", `Unknown creator_id "${cid}"`, "Use a creator_id that exists on the Creators sheet");
    for (const f of ["campaign", "deliverables"] as const)
      if (!text(v[f])) err(S, row, f, `${f} is blank`, `Enter the ${f} for this invitation`);
    const d = toDate(v.post_deadline);
    if (!d) err(S, row, "post_deadline", text(v.post_deadline) ? `"${text(v.post_deadline)}" is not a valid date` : "post_deadline is blank", "Use an Excel date or YYYY-MM-DD, e.g. 2026-12-15");
    if (!mgr) err(S, row, "manager_email", "manager_email is blank", "Enter the brand manager's email address");
    else if (!isEmail(mgr)) err(S, row, "manager_email", `"${mgr}" is not a valid email address`, "Use a full address like manager@domain.com");
    if (id) seen.add(id);
    invitations.push({ invite_id: id, creator_id: cid, campaign: text(v.campaign), deliverables: text(v.deliverables), post_deadline: d ?? "", manager_email: mgr.toLowerCase(), position: invitations.length });
  }

  if (errors.length) {
    const mgrs = [...new Set(invitations.map((i) => i.manager_email).filter(isEmail))];
    return { ok: false, errors, managerEmails: mgrs };
  }
  return { ok: true, creators, invitations };
}
