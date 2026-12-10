import * as fs from "node:fs";
import { createRequire } from "node:module";
import { DatabaseSync } from "node:sqlite";
const require = createRequire(`${process.cwd()}/`);
const XLSX = require("xlsx");
XLSX.set_fs(fs);
const db = new DatabaseSync("data/universities.db", { readOnly: true });
const ids = ["australian national university","charles sturt university","james cook university","southern cross university","university of canberra","university of new england","university of newcastle","university of the sunshine coast","university of wollongong","western sydney university"];
const ph = ids.map(() => "?").join(",");
const fin = db.prepare(`SELECT u.name, f.total_revenue, f.total_expenses, f.net_result FROM uni_finance f JOIN universities u ON u.id=f.uni WHERE f.year=2024 AND f.uni IN (${ph}) ORDER BY u.name`).all(...ids);
const load = db.prepare(`SELECT u.name, l.eftsl_domestic, l.eftsl_overseas, l.eftsl_total FROM uni_load l JOIN universities u ON u.id=l.uni WHERE l.year=2024 AND l.uni IN (${ph}) ORDER BY u.name`).all(...ids);
function book(title, head, rows, source, file) {
  const aoa = [[title], [], head, ...rows.map((r) => Object.values(r)), [], [source]];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  for (let r = 3; r < 3 + rows.length; r++) for (let c = 1; c < head.length; c++) { const cell = ws[XLSX.utils.encode_cell({ r, c })]; if (cell) cell.z = "#,##0"; }
  ws["!cols"] = [{ wch: 36 }, ...head.slice(1).map(() => ({ wch: 22 }))];
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "2024");
  XLSX.writeFile(wb, file);
}
book("University income and spending, 2024 ($'000)", ["University", "Total revenue ($'000)", "Total expenses ($'000)", "Net result ($'000)"], fin,
  "Source: Department of Education, Finance Publication 2024, adjusted financial statements of higher education providers. In thousands of dollars.", "public/exercise/university-finance-2024.xlsx");
book("University student load, 2024 (EFTSL)", ["University", "Domestic EFTSL", "Overseas EFTSL", "Total EFTSL"], load,
  "Source: Department of Education, Selected Higher Education Statistics 2024, Student data, Table 4.3. EFTSL: equivalent full-time student load.", "public/exercise/student-load-2024.xlsx");
for (const f of ["university-finance-2024", "student-load-2024"]) {
  const rows = XLSX.utils.sheet_to_json(XLSX.readFile(`public/exercise/${f}.xlsx`).Sheets["2024"], { header: 1 });
  console.log(f, rows.length, JSON.stringify(rows.find((r) => r[0] === "University of Canberra")));
}
