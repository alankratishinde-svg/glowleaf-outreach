import { it, expect } from "vitest";
import fs from "node:fs";
import { parseWorkbook } from "../lib/workbook";

// The faculty's Glowleaf_Input_Template.xlsx, untouched.
it("accepts the official workbook unchanged", async () => {
  const r = await parseWorkbook(fs.readFileSync("tests/fixtures/official-template.xlsx"));
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  console.log(r.invitations.map((i) => `${i.invite_id} ${i.creator_id} ${i.post_deadline} ${i.manager_email}`).join("\n"));
  expect(r.invitations.length).toBeGreaterThan(0);
  for (const i of r.invitations) expect(i.post_deadline).toMatch(/^\d{4}-\d{2}-\d{2}$/);
});
