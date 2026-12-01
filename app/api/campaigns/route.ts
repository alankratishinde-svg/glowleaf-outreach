import { createRun } from "../../../lib/engine";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Public intake: multipart field `file` (.xlsx); optional field `mode=sample` for captured-mail demo runs. */
export async function POST(req: Request) {
  let form: FormData;
  try { form = await req.formData(); } catch {
    return Response.json({ ok: false, errors: [{ sheet: "(request)", row: null, column: null, problem: "Expected multipart/form-data with a field named file", fix: "POST the workbook as form field `file`" }] }, { status: 400 });
  }
  // brief names the field `file`; any single uploaded file is accepted so a differently named field still works
  const file = form.get("file") ?? [...form.values()].find((v) => v instanceof File) ?? null;
  if (!(file instanceof File) || file.size === 0)
    return Response.json({ ok: false, errors: [{ sheet: "(request)", row: null, column: "file", problem: "No file uploaded", fix: "Choose the creator roster .xlsx" }] }, { status: 400 });
  if (file.size > 5_000_000)
    return Response.json({ ok: false, errors: [{ sheet: "(file)", row: null, column: null, problem: "File is larger than 5 MB", fix: "Upload only the Creators and Invitations sheets" }] }, { status: 413 });
  const mode = form.get("mode") === "sample" ? "sample" : "live";
  const base = process.env.APP_BASE_URL || new URL(req.url).origin;
  const result = await createRun(await file.arrayBuffer(), mode, base);
  return Response.json(result, { status: result.ok ? (result.duplicate ? 200 : 201) : 422 });
}
