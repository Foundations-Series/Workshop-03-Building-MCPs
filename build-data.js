// Downloads the public datasets and builds data/universities.db, plus public/university-data.xlsx (every table, for "Download all")
import { DatabaseSync } from "node:sqlite";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import * as fs from "node:fs";
import * as XLSX from "xlsx";
XLSX.set_fs(fs);

const E = "https://www.education.gov.au/download";
const FINANCE = {
  2019: "12753/finance-2019-financial-reports-higher-education-providers/12739/2019-higher-education-providers-finance-tables/xlsx",
  2020: "15001/finance-2020-financial-reports-higher-education-providers/31448/2020-higher-education-providers-finance-tables/xlsx",
  2021: "15002/finance-2021-financial-reports-higher-education-providers/31456/2021-higher-education-providers-finance-tables/xlsx",
  2022: "17857/finance-2022-financial-reports-higher-education-providers/37442/2022-higher-education-providers-finance-tables/xlsx",
  2023: "18872/finance-2023-financial-reports-higher-education-providers/40111/2023-higher-education-providers-finance-tables/xlsx",
  2024: "19832/finance-2024-financial-reports-higher-education-providers/43011/2024-higher-education-providers-finance-tables/xlsx",
};
const LOAD = {
  2021: "14930/2021-section-4-all-student-load/31352/document/xlsx",
  2022: "17791/2022-section-4-all-student-load/35979/document/xlsx",
  2023: "18594/2023-section-4-all-student-load/39159/document/xlsx",
  2024: "19483/2024-section-4-all-student-load/41932/document/xlsx",
};
const ATO = "https://data.gov.au/data/dataset/03326c3f-c0d3-4af4-afc7-c6ccc0a02223/resource/9ab2e787-6447-468f-9d83-c6294d4ec919/download/ts23individual06taxablestatusstatesa4postcode.xlsx";
const STAFF_RATIOS = "20240/2025-staff-appendix-2-student-staff-ratios/44274/document/xlsx";
const ATTRITION = "19501/2024-section-15-attrition-success-and-retention/41968/document/xlsx";

mkdirSync("raw/uni", { recursive: true });
async function get(path, file) {
  const out = `raw/uni/${file}`;
  if (!existsSync(out)) {
    const res = await fetch(`${E}/${path}`, { headers: { "User-Agent": "Mozilla/5.0" } });
    if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`);
    writeFileSync(out, Buffer.from(await res.arrayBuffer()));
  }
  return XLSX.readFile(out);
}
const rows = (wb, sheet) => XLSX.utils.sheet_to_json(wb.Sheets[sheet], { header: 1 });

// One name per university across every file
const ALIAS = { cquniversity: "central queensland university", "torrens university australia": "torrens university", "curtin university of technology": "curtin university", "university of technology, sydney": "university of technology sydney" };
const key = (s) => {
  const k = String(s).replace(/\([^)]*\)/g, "").replace(/\s+/g, " ").trim().toLowerCase().replace(/^the /, "");
  return ALIAS[k] || k;
};
const GO8 = new Set(["australian national university", "university of melbourne", "university of sydney", "university of new south wales", "university of queensland", "monash university", "university of western australia", "university of adelaide"]);
const unis = new Map();
const uni = (name, state, latest = false) => {
  const k = key(name);
  if (latest && unis.has(k)) unis.get(k).name = String(name).replace(/\([^)]*\)/g, "").trim();
  if (!unis.has(k)) unis.set(k, { id: k, name: String(name).replace(/\([^)]*\)/g, "").trim(), state: state || null });
  else if (state && !unis.get(k).state) unis.get(k).state = state;
  return k;
};
const isInst = (c) => typeof c === "string" && /Universit|Institute|Divinity|Batchelor|Torrens|Bond|Avondale/.test(c) && !/All Institutions|Non-University/.test(c);

// Finance: every line of three statements, every university, 2019–2024
const lines = [];
for (const [year, path] of Object.entries(FINANCE)) {
  const wb = await get(path, `fin${year}.xlsx`);
  const sheets = { performance: /^Financial Performance( - Total)?$/, position: /^Financial Position/, cashflow: /^Cash Flows/ };
  for (const [statement, re] of Object.entries(sheets)) {
    const a = rows(wb, wb.SheetNames.find((s) => re.test(s)));
    const hi = a.findIndex((r) => r.filter(isInst).length > 5);
    const cols = a[hi].map((c, j) => (isInst(c) ? j : -1)).filter((j) => j >= 0);
    const first = cols[0];
    for (const r of a.slice(hi + 1)) {
      const labels = r.slice(0, first).filter((c) => typeof c === "string" && c.trim());
      if (!labels.length) continue;
      for (const j of cols) if (typeof r[j] === "number") lines.push({ year: +year, uni: uni(a[hi][j], null, true), statement, code: labels[0].trim(), item: labels.at(-1).trim(), value: r[j] });
    }
  }
}
console.log(`finance lines: ${lines.length}`);

const METRICS = {
  total_revenue: ["performance", /^Total Revenues? from Continuing/],
  total_expenses: ["performance", /^Total Expenses from Continuing/],
  net_result: ["performance", /^Net Operating Result/],
  international_student_fees: ["performance", /^(International Students|Fee Paying Overseas Students)$/],
  australian_government_funding: ["performance", /^Australian Government Financial Assistance$/],
  hecs_help_payments: ["performance", /^HECS-HELP - Australian Government Payments/],
  research_grants_arc: ["performance", /^Australian Research Council$/],
  research_block_grants: ["performance", /^(Education Research Grants|DEEWR Research Grants)$/],
  investment_income: ["performance", /^Investment Income$/],
  donations_and_bequests: ["performance", /^Donations and Bequests$/],
  employee_costs: ["performance", /^Employee (Related Expenses|Benefits and On-Costs)/],
  depreciation: ["performance", /^Depreciation and Amortisation$/],
  cash: ["position", /^Cash and Cash Equivalents$/],
  other_current_financial_assets: ["position", /^Other Current Financial Assets$/],
  total_assets: ["position", /^TOTAL ASSETS$|^ASSETS$/],
  total_liabilities: ["position", /^TOTAL LIABILITIES$|^LIABILITIES$/],
  operating_cash_flow: ["cashflow", /^Net Cash Inflow\/\(Outflow\) from Operating/],
};
const fin = new Map();
for (const l of lines) {
  const k = `${l.uni}|${l.year}`;
  const o = fin.get(k) || fin.set(k, { uni: l.uni, year: l.year }).get(k);
  for (const [m, [st, re]] of Object.entries(METRICS)) if (o[m] === undefined && l.statement === st && (re.test(l.code) || re.test(l.item))) o[m] = l.value;
}

// Student load (EFTSL) by citizenship, 2021–2024
const load = [];
for (const [year, path] of Object.entries(LOAD)) {
  const wb = await get(path, `stu${year}_s4.xlsx`);
  const a = rows(wb, "4.3");
  const hi = a.findIndex((r) => r.includes("Institution"));
  const h = a[hi];
  const ci = (re) => h.findIndex((c) => re.test(c || ""));
  let state = null;
  for (const r of a.slice(hi + 1)) {
    if (r[0]) state = r[0];
    if (!isInst(r[1])) continue;
    load.push({ uni: uni(r[1], state), year: +year, domestic: r[ci(/^Domestic/i)], overseas: r[ci(/^Overseas/i)], total: r[ci(/^Total/i)] });
  }
}
console.log(`load rows: ${load.length}`);

// Onshore EFTSL and staff FTE, 2015–2024
const staff = [];
{
  const wb = await get(STAFF_RATIOS, "staff2025_app2.xlsx");
  const a = rows(wb, "A2.02");
  const groups = a[3], years = a[4];
  const block = (re) => { const s = groups.findIndex((c) => re.test(c || "")); return years.map((y, j) => (j >= s && typeof y === "number" ? [y, j] : null)).filter(Boolean).slice(0, 10); };
  const cols = { eftsl_onshore: block(/^EFTSL Onshore/), fte_all_staff: block(/^FTE All Staff/), fte_academic: block(/^FTE Academic/), fte_professional: block(/^FTE Professional|^FTE Non-Academic/) };
  let state = null;
  for (const r of a.slice(5)) {
    if (r[0]) state = r[0];
    if (!isInst(r[2])) continue;
    const id = uni(r[2], state);
    for (const [y] of cols.eftsl_onshore) {
      const o = { uni: id, year: y };
      for (const [c, list] of Object.entries(cols)) o[c] = r[list.find(([yy]) => yy === y)?.[1]] ?? null;
      staff.push(o);
    }
  }
}
console.log(`staff rows: ${staff.length}`);

// First-year attrition, 2014–2023
const attrition = [];
{
  const wb = await get(ATTRITION, "stu2024_s15.xlsx");
  const a = rows(wb, "15.3");
  const hi = a.findIndex((r) => r.includes(2014));
  for (const r of a.slice(hi + 1)) {
    if (!isInst(r[1])) continue;
    const id = uni(r[1], r[0]);
    a[hi].forEach((y, j) => { if (typeof y === "number" && r[j] > 0) attrition.push({ uni: id, year: y, rate: r[j] }); });
  }
}

// HELP (HECS) debt by postcode, ATO Taxation Statistics Table 6B
const help = [];
{
  const file = "raw/ato.xlsx";
  if (!existsSync(file)) {
    const res = await fetch(ATO, { headers: { "User-Agent": "Mozilla/5.0" } });
    if (!res.ok) throw new Error(`ATO table: HTTP ${res.status}`);
    writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
  const wb = XLSX.readFile(file, { sheets: "Table 6B" });
  const [, h, ...r] = XLSX.utils.sheet_to_json(wb.Sheets["Table 6B"], { header: 1 });
  const col = (label) => h.findIndex((c) => String(c).replace(/\s+/g, " ").replace(/\d+(?= |$)/g, "").trim() === label);
  const [st, pc, ind, hn, hd] = [h.findIndex((c) => /^State/.test(c)), col("Postcode"), col("Individuals no."), col("HELP debt balance no."), col("HELP debt balance $")];
  if ([st, pc, ind, hn, hd].includes(-1)) throw new Error("ATO HELP columns not found");
  for (const x of r) if (/^\d{3,4}$/.test(String(x[pc]))) help.push([String(x[pc]).padStart(4, "0"), x[st], x[ind], x[hn] || 0, x[hd] || 0]);
}
console.log(`HELP postcodes: ${help.length}`);

mkdirSync("data", { recursive: true });
rmSync("data/universities.db", { force: true });
const db = new DatabaseSync("data/universities.db");
db.exec(`
DROP TABLE IF EXISTS universities; DROP TABLE IF EXISTS uni_finance_lines; DROP TABLE IF EXISTS uni_finance;
DROP TABLE IF EXISTS help_by_postcode; DROP TABLE IF EXISTS uni_load; DROP TABLE IF EXISTS uni_staff; DROP TABLE IF EXISTS uni_attrition;
CREATE TABLE universities (id TEXT PRIMARY KEY, name TEXT, state TEXT, go8 INTEGER);
CREATE TABLE uni_finance_lines (uni TEXT, year INTEGER, statement TEXT, code TEXT, item TEXT, value_thousands REAL);
CREATE TABLE uni_finance (uni TEXT, year INTEGER, ${Object.keys(METRICS).map((m) => `${m} REAL`).join(", ")}, PRIMARY KEY (uni, year));
CREATE TABLE uni_load (uni TEXT, year INTEGER, eftsl_domestic REAL, eftsl_overseas REAL, eftsl_total REAL, PRIMARY KEY (uni, year));
CREATE TABLE uni_staff (uni TEXT, year INTEGER, eftsl_onshore REAL, fte_all_staff REAL, fte_academic REAL, fte_professional REAL, PRIMARY KEY (uni, year));
CREATE TABLE help_by_postcode (postcode TEXT PRIMARY KEY, state TEXT, individuals INTEGER, people_with_help_debt INTEGER, help_debt_total REAL);
CREATE TABLE uni_attrition (uni TEXT, year INTEGER, attrition_rate REAL, PRIMARY KEY (uni, year));`);
db.exec("BEGIN");
const ins = (sql) => db.prepare(sql);
const iu = ins("INSERT INTO universities VALUES (?,?,?,?)");
for (const u of unis.values()) iu.run(u.id, u.name, u.state, GO8.has(u.id) ? 1 : 0);
const il = ins("INSERT INTO uni_finance_lines VALUES (?,?,?,?,?,?)");
for (const l of lines) il.run(l.uni, l.year, l.statement, l.code, l.item, l.value);
const fi = ins(`INSERT INTO uni_finance VALUES (?,?,${Object.keys(METRICS).map(() => "?").join(",")})`);
for (const o of fin.values()) fi.run(o.uni, o.year, ...Object.keys(METRICS).map((m) => o[m] ?? null));
const li = ins("INSERT OR REPLACE INTO uni_load VALUES (?,?,?,?,?)");
for (const l of load) li.run(l.uni, l.year, l.domestic, l.overseas, l.total);
const si = ins("INSERT OR REPLACE INTO uni_staff VALUES (?,?,?,?,?,?)");
for (const s of staff) si.run(s.uni, s.year, s.eftsl_onshore, s.fte_all_staff, s.fte_academic, s.fte_professional);
const ai = ins("INSERT OR REPLACE INTO uni_attrition VALUES (?,?,?)");
for (const t of attrition) ai.run(t.uni, t.year, t.rate);
const hi2 = ins("INSERT OR REPLACE INTO help_by_postcode VALUES (?,?,?,?,?)");
for (const x of help) hi2.run(...x);
db.exec("COMMIT");

// Coverage check: every university with finance data should join to load and staff
const q = (sql) => db.prepare(sql).all();
console.log("universities:", unis.size);
console.log("finance without 2024 load:", q("SELECT DISTINCT f.uni FROM uni_finance f LEFT JOIN uni_load l ON l.uni=f.uni AND l.year=2024 WHERE f.year=2024 AND l.uni IS NULL").map((r) => r.uni));
console.log("finance without staff:", q("SELECT DISTINCT f.uni FROM uni_finance f LEFT JOIN uni_staff s ON s.uni=f.uni AND s.year=2024 WHERE f.year=2024 AND s.uni IS NULL").map((r) => r.uni));
console.log("metric gaps 2024:", q(`SELECT uni FROM uni_finance WHERE year=2024 AND (${Object.keys(METRICS).map((m) => `${m} IS NULL`).join(" OR ")})`).map((r) => r.uni));
console.log("names seen only outside finance:", [...unis.keys()].filter((k) => !fin.has(`${k}|2024`)));

// Download all: every table as one Excel workbook, with a sheet saying where each came from
const { DATASETS } = await import("./datasets.js");
const book = XLSX.utils.book_new();
const about = [["University data, as used by the AI in the Building MCPs workshop"], [], ["Sheet", "What it is", "Published by", "Years", "Original download"]];
for (const d of DATASETS.filter((d) => d.sql)) {
  const sheet = d.name.replace(/[^\w ()]/g, "").slice(0, 31);
  about.push([sheet, d.contains, d.agency, d.years, d.download]);
  XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(db.prepare(`${d.sql} ORDER BY 1, 2`).all()), sheet);
}
book.SheetNames.unshift("About");
book.Sheets.About = XLSX.utils.aoa_to_sheet(about);
XLSX.writeFile(book, "public/university-data.xlsx", { compression: true });
console.log("wrote public/university-data.xlsx");
