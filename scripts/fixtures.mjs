// Generates public/glowleaf-template.xlsx and public/sample-campaign.xlsx (the fixed acceptance case).
import ExcelJS from "exceljs";
export async function workbook(creators, invites) {
  const wb = new ExcelJS.Workbook();
  const c = wb.addWorksheet("Creators");
  c.addRow(["creator_id", "name", "email", "niche", "standard_fee", "max_fee"]);
  creators.forEach((r) => c.addRow(r));
  const i = wb.addWorksheet("Invitations");
  i.addRow(["invite_id", "creator_id", "campaign", "deliverables", "post_deadline", "manager_email"]);
  invites.forEach((r) => i.addRow(r));
  return Buffer.from(await wb.xlsx.writeBuffer());
}
const names = ["Riya Kapoor", "Aarav Mehta", "Isha Nair", "Kabir Rao", "Meera Iyer", "Dev Shah", "Tara Bose", "Neel Joshi"];
export const sampleCreators = names.map((n, k) => [`C10${k + 1}`, n, `${n.split(" ")[0].toLowerCase()}@example.com`, "Skincare", 10000, 14000]);
export const sampleInvites = names.map((_, k) => [`INV-10${k + 1}`, `C10${k + 1}`, "Glow Serum Launch", "1 organic Reel and 2 Stories", new Date(Date.UTC(2026, 11, 15)), "manager@example.com"]);
if (process.argv[1].endsWith("fixtures.mjs")) {
  const fs = await import("node:fs");
  fs.writeFileSync("public/glowleaf-template.xlsx", await workbook([["C001", "Riya Kapoor", "riya.kapoor@example.com", "Skincare", 10000, 14000]], [["INV-001", "C001", "Glow Serum Launch", "1 Reel and 2 Stories", new Date(Date.UTC(2026, 11, 15)), "manager@example.com"]]));
  fs.writeFileSync("public/sample-campaign.xlsx", await workbook(sampleCreators, sampleInvites));
  console.log("wrote public/*.xlsx");
}
