import { describe, it, expect } from "vitest";
import { parseWorkbook, toDate } from "../lib/workbook";
// @ts-expect-error plain JS fixture helper
import { workbook, sampleCreators, sampleInvites } from "../scripts/fixtures.mjs";

const C = [["C1", "A", "a@x.com", "Skin", 10000, 14000]];
const I = [["INV-1", "C1", "Camp", "1 Reel", "2026-12-15", "m@x.com"]];
const errs = async (c: unknown[][], i: unknown[][]) => { const r = await parseWorkbook(await workbook(c, i)); return r.ok ? [] : r.errors; };

describe("workbook intake", () => {
  it("accepts the sample campaign and keeps order", async () => {
    const r = await parseWorkbook(await workbook(sampleCreators, sampleInvites));
    expect(r.ok).toBe(true);
    if (r.ok) { expect(r.invitations.map((i) => i.invite_id)).toEqual(sampleInvites.map((i: unknown[]) => i[0])); expect(r.invitations[0].post_deadline).toBe("2026-12-15"); }
  });
  it("accepts a single invitation with ISO date string", async () => expect(await errs(C, I)).toEqual([]));
  it("reports field-level errors across the batch", async () => {
    const e = await errs(
      [["C1", "A", "bad", "Skin", 10000, 9000], ["C1", "B", "b@x.com", "S", "", 5]],
      [["INV-1", "C9", "Camp", "", "15/13/2026", ""], ["INV-1", "C1", "Camp", "x", "2026-12-15", "m@x.com"]]);
    const cols = e.map((x) => `${x.sheet}:${x.row}:${x.column}`);
    expect(cols).toEqual(expect.arrayContaining(["Creators:2:email", "Creators:2:max_fee", "Creators:3:creator_id", "Creators:3:standard_fee", "Invitations:2:creator_id", "Invitations:2:deliverables", "Invitations:2:post_deadline", "Invitations:2:manager_email", "Invitations:3:invite_id"]));
  });
  it("rejects missing sheet and missing header", async () => {
    const r = await parseWorkbook(Buffer.from("not a zip"));
    expect(r.ok).toBe(false);
    const e = await errs([["C1"]], []);
    expect(e.some((x) => x.problem.includes("no invitation rows"))).toBe(true);
  });
  it("parses dates without timezone drift", () => {
    expect(toDate(new Date(Date.UTC(2026, 11, 15)))).toBe("2026-12-15");
    expect(toDate("2026-02-30")).toBeNull();
    expect(toDate(46371)).toBe("2026-12-15");
  });
});
