import { runView } from "../../../../lib/engine";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const v = await runView((await params).token);
  return v ? Response.json(v) : new Response("not found", { status: 404 });
}
