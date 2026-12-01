// Writes a 2-invite live workbook for the real-inbox demo. Usage: node scripts/demo-workbook.mjs <inbox> <out.xlsx>
import fs from "node:fs";
import { workbook } from "./fixtures.mjs";
const [me, out] = process.argv.slice(2);
const d = new Date(Date.UTC(2026, 11, 20));
fs.writeFileSync(out, await workbook(
  [["C201", "Demo Creator A", me, "Skincare", 10000, 14000], ["C202", "Demo Creator B", me, "Skincare", 9000, 12000]],
  [["INV-201", "C201", "Glow Serum Launch", "1 organic Reel and 2 Stories", d, me], ["INV-202", "C202", "Glow Serum Launch", "1 organic Reel and 2 Stories", d, me]]));
console.log("wrote", out);
