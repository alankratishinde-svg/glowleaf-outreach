import { timingSafeEqual } from "node:crypto";
import { tick } from "../../../lib/engine";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${process.env.WORKER_SECRET ?? ""}`);
  if (!process.env.WORKER_SECRET || got.length !== want.length || !timingSafeEqual(got, want)) return new Response("unauthorized", { status: 401 });
  const sent = await tick();
  return Response.json({ ok: true, dispatched: sent });
}
