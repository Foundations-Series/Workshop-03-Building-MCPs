// Request handler. Vercel runs this directly; dev.js wraps it for local use.
import { readFileSync } from "node:fs";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createServer } from "./tools.js";
import { chat, MAX_QUESTIONS_PER_HOUR } from "./chat.js";
import { DATASETS } from "./datasets.js";
import { db, EXPLORER_STANDALONE } from "./tools.js";
import { marked } from "marked";

function notes(title, file) {
  return `<!doctype html><html lang="en-AU"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title>
<style>body{font:18px/1.55 "Avenir Next","Segoe UI",system-ui,sans-serif;max-width:860px;margin:40px auto;padding:0 20px}table{border-collapse:collapse}td,th{border-top:1px solid #ddd;padding:6px 10px;text-align:left;vertical-align:top}code{background:#f3f4f6;padding:1px 4px;border-radius:4px}</style>
<p><a href="/presenter">← Presenter links</a></p>${marked.parse(readFileSync(file, "utf8"))}</html>`;
}

const page = readFileSync(new URL("./public/index.html", import.meta.url), "utf8");
const pages = {
  "/": [page, "text/html"],
  "/data": [page, "text/html"],
  "/explorer": [EXPLORER_STANDALONE, "text/html"],
  "/exercise": [`<!doctype html><html lang="en-AU"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Exercise files</title>
<body style="font:20px/1.5 'Avenir Next','Segoe UI',system-ui,sans-serif;max-width:640px;margin:48px auto;padding:0 20px">
<h1>How much does the University of Canberra spend per student?</h1>
<p>Download both files. Find the answer. You've got 10 minutes.</p>
<p><a href="/exercise/university-finance-2024.xlsx">1. The spending file (university-finance-2024.xlsx)</a></p>
<p><a href="/exercise/student-load-2024.xlsx">2. The student numbers file (student-load-2024.xlsx)</a></p>
<p style="color:#666">No Excel? <a href="/data">Every table is on the data page</a>, searchable in the browser.</p></body></html>`, "text/html"],
  "/slides": [readFileSync(new URL("./workshop/slides/index.html", import.meta.url), "utf8"), "text/html"],
  "/presenter": [readFileSync(new URL("./workshop/presenter.html", import.meta.url), "utf8"), "text/html"],
  "/print/exercise": [readFileSync(new URL("./workshop/exercise.html", import.meta.url), "utf8"), "text/html"],
  "/print/menu-card": [readFileSync(new URL("./workshop/menu-card.html", import.meta.url), "utf8"), "text/html"],
  "/notes/script": [notes("Talking points", new URL("./workshop/SCRIPT.md", import.meta.url)), "text/html"],
  "/notes/plan": [notes("Run sheet", new URL("./workshop/WORKSHOP-PLAN.md", import.meta.url)), "text/html"],
  "/marked.js": [readFileSync(new URL("./node_modules/marked/lib/marked.umd.js", import.meta.url), "utf8"), "text/javascript"],
};
const EXERCISE = {
  "/exercise/university-finance-2024.xlsx": new URL("./public/exercise/university-finance-2024.xlsx", import.meta.url),
  "/exercise/student-load-2024.xlsx": new URL("./public/exercise/student-load-2024.xlsx", import.meta.url),
};
const DOWNLOAD_ALL = new URL("./public/university-data.xlsx", import.meta.url);

const send = (res, status, body, type = "application/json") => {
  res.statusCode = status;
  res.setHeader("content-type", type);
  res.end(type === "application/json" ? JSON.stringify(body) : body);
};

const readJson = async (req) => {
  if (req.body !== undefined) return typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body;
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return chunks.length ? JSON.parse(Buffer.concat(chunks)) : {};
};

// Rough limits, per server instance. Everyone at a venue shares one IP, so count per browser.
// The real cap on cost is the spend limit on the API key.
const asked = new Map();
const MAX_ROOM_PER_HOUR = Number(process.env.CHAT_MAX_ROOM_PER_HOUR || 300);
function overLimit(who) {
  const hourAgo = Date.now() - 3600_000;
  const recent = (key) => (asked.get(key) || []).filter((t) => t > hourAgo);
  const mine = recent(who), room = recent("*");
  if (mine.length >= MAX_QUESTIONS_PER_HOUR || room.length >= MAX_ROOM_PER_HOUR) return true;
  asked.set(who, [...mine, Date.now()]);
  asked.set("*", [...room, Date.now()]);
  return false;
}

export function checkChat({ message, history, browser }, ip) {
  if (!message?.trim()) return [400, "Type a question first."];
  if (message.length > 1000) return [400, "Keep the question under 1,000 characters."];
  if (!Array.isArray(history || []) || (history || []).some((m) => !["user", "assistant"].includes(m?.role))) return [400, "That chat history isn't valid. Start a new chat."];
  if ((history || []).length > 60 || JSON.stringify(history || []).length > 200_000) return [400, "This chat is getting long. Start a new one."];
  if (!process.env.ANTHROPIC_API_KEY) return [503, "The chat isn't switched on yet."];
  if (overLimit(String(browser || ip).slice(0, 64))) return [429, "That's the question limit for this hour. Try again later, or ask the person next to you."];
  return null;
}

export const dataList = () =>
  DATASETS.map(({ id, name, agency, years, contains, tools, page, download, exercise, api }) => ({ id, name, agency, years, contains, tools, page, download, exercise, kind: api ? "api" : "table" }));

// Rows of a stored dataset: filter by any text column, pick a year, sort by any column
export function rows(id, { q = "", year = "", sort = "", dir = "asc", limit = 500 } = {}) {
  const d = DATASETS.find((d) => d.id === id && d.sql);
  if (!d) return null;
  const sample = db.prepare(`SELECT * FROM (${d.sql}) LIMIT 1`).get();
  const columns = Object.keys(sample);
  const text = columns.filter((c) => typeof sample[c] === "string");
  const where = [], args = [];
  if (q) { where.push(`(${text.map((c) => `"${c}" LIKE ?`).join(" OR ")})`); args.push(...text.map(() => `%${q}%`)); }
  if (year && columns.includes("year")) { where.push("year = ?"); args.push(Number(year)); }
  const w = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const by = columns.includes(sort) ? sort : d.sort;
  const order = `ORDER BY "${by}" ${dir === "desc" ? "DESC" : "ASC"}${by !== "year" && columns.includes("year") ? ", year" : ""}`;
  return {
    name: d.name,
    columns,
    years: columns.includes("year") ? db.prepare(`SELECT DISTINCT year FROM (${d.sql}) ORDER BY year DESC`).all().map((r) => r.year) : [],
    rows: db.prepare(`SELECT * FROM (${d.sql}) ${w} ${order} LIMIT ${Number(limit) || 500}`).all(...args).map((r) => ({ ...r })),
    total: db.prepare(`SELECT COUNT(*) AS n FROM (${d.sql}) ${w}`).get(...args).n,
    sort: by,
  };
}

const csvCell = (v) => (v == null ? "" : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
export function csv(id) {
  const r = rows(id, { limit: 1e6 });
  return r && [r.columns.join(","), ...r.rows.map((row) => r.columns.map((c) => csvCell(row[c])).join(","))].join("\n");
}

// What a live API sends back, exactly as it comes
export async function apiPayload(id) {
  const d = DATASETS.find((d) => d.id === id && d.api);
  if (!d) return null;
  const res = await fetch(d.api, { signal: AbortSignal.timeout(10000) });
  const text = await res.text();
  const lines = text.split("\n");
  return { name: d.name, url: d.api, status: res.status, lines: lines.length, text: lines.slice(0, 40).join("\n") };
}

async function handle(req, res) {
  const url = new URL(req.url, "http://x");
  const { pathname } = url;

  if (req.method === "GET" && pages[pathname]) return send(res, 200, ...pages[pathname]);
  if (req.method === "GET" && pathname === "/api/health") return send(res, 200, { status: "ok" });
  if (req.method === "GET" && pathname === "/api/data") return send(res, 200, dataList());
  if (req.method === "GET" && pathname === "/api/data/rows") {
    const p = Object.fromEntries(url.searchParams);
    const r = rows(p.id, { q: String(p.q || "").slice(0, 100), year: p.year, sort: p.sort, dir: p.dir });
    return r ? send(res, 200, r) : send(res, 404, { error: "No table for that dataset." });
  }
  if (req.method === "GET" && pathname === "/api/data/csv") {
    const id = url.searchParams.get("id");
    const body = csv(id);
    if (!body) return send(res, 404, { error: "No table for that dataset." });
    res.setHeader("content-disposition", `attachment; filename="${id}.csv"`);
    return send(res, 200, body, "text/csv; charset=utf-8");
  }
  if (req.method === "GET" && pathname === "/api/data/api") {
    const r = await apiPayload(url.searchParams.get("id"));
    return r ? send(res, 200, r) : send(res, 404, { error: "No API for that dataset." });
  }
  const ex = EXERCISE[pathname];
  if (req.method === "GET" && ex) {
    res.setHeader("content-disposition", `attachment; filename="${pathname.split("/").pop()}"`);
    return send(res, 200, readFileSync(ex), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  }
  if (req.method === "GET" && pathname === "/university-data.xlsx") {
    res.setHeader("content-disposition", 'attachment; filename="university-data.xlsx"');
    return send(res, 200, readFileSync(DOWNLOAD_ALL), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  }

  if (req.method === "POST" && pathname === "/api/chat") {
    const body = await readJson(req);
    const ip = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "").split(",")[0];
    const problem = checkChat(body, ip);
    if (problem) return send(res, problem[0], { error: problem[1] });

    res.statusCode = 200;
    res.setHeader("content-type", "application/x-ndjson");
    const emit = (event) => res.write(`${JSON.stringify(event)}\n`);
    try {
      await chat({ history: body.history, message: body.message, emit });
    } catch (e) {
      emit({ type: "error", error: `The AI call failed: ${e.message}` });
    }
    return res.end();
  }

  if (pathname === "/mcp") {
    if (req.method !== "POST") return send(res, 405, { error: "Method not allowed" });
    const body = await readJson(req);
    const server = createServer();
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on("close", () => { transport.close(); server.close(); });
    await server.connect(transport);
    return transport.handleRequest(req, res, body);
  }

  send(res, 404, { error: "Not found" });
}

export default async function handler(req, res) {
  try {
    await handle(req, res);
  } catch (e) {
    if (!res.headersSent) send(res, 400, { error: e.message });
    else res.end();
  }
}
