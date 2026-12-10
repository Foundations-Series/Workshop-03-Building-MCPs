import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const PORT = 3998;
const BASE = `http://localhost:${PORT}`;
const env = { ...process.env, PORT };
if (process.env.LIVE !== "1") delete env.ANTHROPIC_API_KEY;
const srv = spawn("node", ["dev.js"], { env, stdio: "ignore" });
for (let i = 0; i < 50; i++) {
  if (await fetch(`${BASE}/api/data`).then((r) => r.ok, () => false)) break;
  await new Promise((r) => setTimeout(r, 200));
}

let passed = 0;
let total = 0;
const LIVE = process.env.LIVE === "1";
const test = async (name, fn) => {
  total++;
  try { await fn(); passed++; console.log(`ok   ${name}`); }
  catch (e) { console.log(`FAIL ${name}\n     ${e.message}`); process.exitCode = 1; }
};

try {
  const client = new Client({ name: "test", version: "1" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${BASE}/mcp`)));
  const call = async (name, args) => {
    const r = await client.callTool({ name, arguments: args });
    return { isError: r.isError, data: JSON.parse(r.content[0].text) };
  };

  await test("exposes one tool per file, plus calculate and the explorer", async () => {
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map((t) => t.name).sort(), ["calculate", "find_university", "get_dropout_rate", "get_finance", "get_hecs_debt", "get_staff", "get_student_load", "open_explorer"], "version 1: the comment block is still in place");
    assert.ok(tools.every((t) => t.annotations?.readOnlyHint), "every tool is read-only");
    assert.equal(tools.find((t) => t.name === "open_explorer")._meta.ui.resourceUri, "ui://universities/explorer.html");
  });

  await test("the AI's path for UC matches the room's: $34,416 per student", async () => {
    const found = await call("find_university", { query: "UC" });
    assert.deepEqual(found.data.universities, [{ name: "University of Canberra", state: "Australian Capital Territory" }]);
    const fin = await call("get_finance", { university: "University of Canberra", year: 2024 });
    assert.equal(fin.data.total_expenses_thousands, 412576);
    assert.match(fin.data.source, /Finance Publication/);
    const load = await call("get_student_load", { university: "University of Canberra", year: 2024 });
    assert.equal(load.data.total_eftsl, 11988);
    const sum = await call("calculate", { expression: "412,576 * 1000 / 11988" });
    assert.equal(Math.round(sum.data.result), 34416);
  });

  await test("tools don't hand back ready-made ratios", async () => {
    const fin = await call("get_finance", { university: "ANU", year: 2024 });
    const load = await call("get_student_load", { university: "ANU" });
    for (const k of [...Object.keys(fin.data), ...Object.keys(load.data)]) assert.doesNotMatch(k, /per_student|share|ratio/);
    assert.equal(load.data.year, 2024, "year defaults to 2024");
  });

  await test("find_university by state lists both ACT universities", async () => {
    const { data } = await call("find_university", { query: "ACT" });
    assert.deepEqual(data.universities.map((u) => u.name), ["Australian National University", "University of Canberra"]);
  });

  await test("clear errors: ambiguous name, unknown name, missing year, bad sum", async () => {
    assert.match((await call("get_finance", { university: "Queensland" })).data.error, /matches \d+ universities/);
    assert.match((await call("get_finance", { university: "Hogwarts" })).data.error, /No university matches/);
    const r = await client.callTool({ name: "get_student_load", arguments: { university: "UC", year: 2019 } });
    assert.ok(r.isError, "student load starts in 2021");
    assert.match((await call("calculate", { expression: "process.exit()" })).data.error, /Only numbers/);
    assert.match((await call("calculate", { expression: "1/0" })).data.error, /doesn't give a number/);
  });

  await test("open_explorer returns its settings, and the view has every university inlined", async () => {
    const r = await client.callTool({ name: "open_explorer", arguments: { state: "ACT", highlight: ["University of Canberra"] } });
    assert.equal(r.structuredContent.state, "ACT");
    const view = await client.readResource({ uri: "ui://universities/explorer.html" });
    const html = view.contents[0].text;
    assert.match(html, /window\.McpApps=/);
    assert.match(html, /"per_student":34416/);
  });

  await test("explorer page and exercise files", async () => {
    const page = await fetch(`${BASE}/explorer?state=ACT`);
    assert.equal(page.status, 200);
    assert.doesNotMatch(await page.text(), /window\.McpApps=/, "the chat page's copy runs without the SDK");
    assert.equal((await fetch(`${BASE}/exercise`)).status, 200);
    for (const f of ["university-finance-2024.xlsx", "student-load-2024.xlsx"]) {
      const r = await fetch(`${BASE}/exercise/${f}`);
      assert.equal(r.status, 200, f);
      assert.ok((await r.arrayBuffer()).byteLength > 1000, f);
    }
  });

  await test("every tool named on the data page exists", async () => {
    const names = new Set((await client.listTools()).tools.map((t) => t.name));
    const list = await fetch(`${BASE}/api/data`).then((r) => r.json());
    for (const d of list) for (const t of d.tools) assert.ok(names.has(t), `${d.name} names missing tool ${t}`);
  });

  // Version 2 as it will be on stage: the same files.js with the comment lines deleted
  const { readFileSync, writeFileSync, rmSync } = await import("node:fs");
  const v2src = readFileSync("files.js", "utf8").split("\n").filter((l) => !l.includes("VERSION 2:")).join("\n");
  writeFileSync(".files-v2.test.mjs", v2src);
  const { fileTools } = await import("./.files-v2.test.mjs");
  rmSync(".files-v2.test.mjs");
  const { McpServer } = await import("@modelcontextprotocol/sdk/server/mcp.js");
  const { InMemoryTransport } = await import("@modelcontextprotocol/sdk/inMemory.js");
  const { DatabaseSync } = await import("node:sqlite");
  const v2server = new McpServer({ name: "v2", version: "1" });
  for (const [n, tool] of Object.entries(fileTools(new DatabaseSync("data/universities.db", { readOnly: true })))) {
    v2server.registerTool(n, { description: tool.description, inputSchema: tool.input }, async (args) => {
      try { return { content: [{ type: "text", text: JSON.stringify(await tool.run(args)) }] }; }
      catch (e) { return { content: [{ type: "text", text: JSON.stringify({ error: e.message }) }], isError: true }; }
    });
  }
  const [ct, st] = InMemoryTransport.createLinkedPair();
  await v2server.connect(st);
  const c2 = new Client({ name: "test-v2", version: "1" });
  await c2.connect(ct);
  const call2 = async (name, args) => {
    const r = await c2.callTool({ name, arguments: args });
    return { isError: r.isError, data: JSON.parse(r.content[0].text) };
  };

  await test("version 2 adds the whole-file reads and rank, version 1 stays as it was", async () => {
    const names = (await c2.listTools()).tools.map((t) => t.name).sort();
    assert.deepEqual(names, ["calculate", "find_university", "get_all_finance", "get_all_student_load", "get_dropout_rate", "get_finance", "get_hecs_debt", "get_staff", "get_student_load", "rank"]);
    assert.equal((await client.listTools()).tools.length, 8, "the server is version 1 until the comment lines are deleted");
  });

  await test("version 2: most per student in four calls; Batchelor's 18 students put it first, ANU second", async () => {
    const fin = (await call2("get_all_finance", { year: 2024 })).data.rows;
    const load = (await call2("get_all_student_load", { year: 2024 })).data.rows;
    assert.equal(fin.length, 43);
    const eftsl = Object.fromEntries(load.map((l) => [l.university, l.total_eftsl]));
    const sums = fin.map((f) => ({ label: f.university, expression: `${f.total_expenses_thousands} * 1000 / ${eftsl[f.university]}` }));
    const { results } = (await call2("calculate", { sums })).data;
    const { ranked } = (await call2("rank", { items: results.map((r) => ({ label: r.label, value: r.result })) })).data;
    assert.equal(ranked[0].label, "Batchelor Institute of Indigenous Tertiary Education");
    assert.equal(ranked[1].label, "Australian National University");
    assert.equal(Math.round(ranked[1].value), 86412);
  });

  await test("version 1: staff, dropout rate and HECS debt for UC and 2612", async () => {
    assert.equal((await call("get_staff", { university: "UC", year: 2024 })).data.all_staff_fte, 1409);
    assert.equal((await call("get_dropout_rate", { university: "UC" })).data.dropout_rate_pct, 18.45);
    const h = (await call("get_hecs_debt", { postcode: "2612" })).data;
    assert.equal(h.people_with_hecs_debt, 3785);
    assert.equal(h.state, "ACT");
    assert.ok((await client.callTool({ name: "get_hecs_debt", arguments: { postcode: "26a" } })).isError);
  });

  await test("calculate takes one sum or a list", async () => {
    assert.equal((await call("calculate", { expression: "1+1" })).data.result, 2);
    assert.deepEqual((await call("calculate", { sums: [{ label: "UC", expression: "412,576 * 1000 / 11988" }] })).data.results[0].result, 34415.75);
  });

  await test("agent guard blocks prod deploys, pushes to main and .env reads, allows normal work", async () => {
    const { spawnSync } = await import("node:child_process");
    const guard = (command) => spawnSync("dev/agent-guard.sh", { input: JSON.stringify({ tool_input: { command } }) }).status;
    for (const c of ["vercel deploy --prod", "git push origin HEAD:main", "git push --force", "cat .env.local", "echo $ANTHROPIC_API_KEY", "gh pr merge 1"]) assert.equal(guard(c), 2, c);
    for (const c of ["npm test", "make check", "git push -u origin fix/x", "vercel deploy"]) assert.equal(guard(c), 0, c);
  });

  await test("presenter pages: slides, links, notes and print sheets are served", async () => {
    for (const [path, text] of [["/slides", "Meet the data"], ["/presenter", "In slide order"], ["/notes/script", "talking points"], ["/notes/plan", "run sheet"], ["/print/exercise", "Your turn, by hand"], ["/print/menu-card", "Break it"]]) {
      const r = await fetch(`${BASE}${path}`);
      assert.equal(r.status, 200, path);
      assert.match(await r.text(), new RegExp(text, "i"), path);
    }
  });

  await test("health route answers without touching the data", async () => {
    assert.deepEqual(await fetch(`${BASE}/api/health`).then((r) => r.json()), { status: "ok" });
  });

  await test("chat page loads", async () => {
    assert.equal((await fetch(BASE)).status, 200);
    assert.equal((await fetch(`${BASE}/marked.js`)).status, 200);
  });

  await test("chat rejects an empty question", async () => {
    assert.equal((await fetch(`${BASE}/api/chat`, { method: "POST", body: JSON.stringify({ message: " " }) })).status, 400);
  });

  await test("chat checks length and rate limit, no passcode", async () => {
    const { checkChat } = await import("./server.js");
    const saved = { ...process.env };
    process.env.ANTHROPIC_API_KEY = "test";
    try {
      assert.equal(checkChat({ message: "x".repeat(1001) }, "1.1.1.1")[0], 400);
      assert.equal(checkChat({ message: "hi" }, "1.1.1.1"), null);
      let last;
      for (let i = 0; i < 25; i++) last = checkChat({ message: "hi", browser: "a" }, "2.2.2.2");
      assert.equal(last[0], 429);
      assert.equal(checkChat({ message: "hi", browser: "b" }, "2.2.2.2"), null, "a second browser on the same wifi still gets in");
    } finally {
      process.env = saved;
    }
  });

  await test("data page lists every dataset, exercise files first", async () => {
    assert.equal((await fetch(`${BASE}/data`)).status, 200);
    const list = await fetch(`${BASE}/api/data`).then((r) => r.json());
    assert.deepEqual(list.slice(0, 2).map((d) => d.exercise), ["Finance 2024", "Students 2024"]);
    assert.ok(list.every((d) => d.download.startsWith("https://") && d.page.startsWith("https://")));
  });

  await test("exercise in the browser: UC 412,576 expenses and 11,988 students in 2024", async () => {
    const get = (p) => fetch(`${BASE}/api/data/rows?${new URLSearchParams(p)}`).then((r) => r.json());
    const fin = await get({ id: "finance", q: "canberra", year: 2024 });
    assert.equal(fin.rows.find((r) => r.university === "University of Canberra").total_expenses, 412576);
    const load = await get({ id: "load", year: 2024, sort: "eftsl_total", dir: "desc" });
    assert.equal(load.total, 43);
    const band = load.rows.filter((r) => r.eftsl_total >= 11000 && r.eftsl_total <= 13000).map((r) => r.university).sort();
    assert.deepEqual(band, ["Southern Cross University", "University of Canberra", "University of Southern Queensland", "University of the Sunshine Coast"]);
  });

  await test("data rows: bad sort column falls back, filter can't inject SQL, unknown dataset is 404", async () => {
    const r = await fetch(`${BASE}/api/data/rows?id=load&sort=${encodeURIComponent("x; DROP TABLE uni_load")}&q=${encodeURIComponent("x' OR 1=1 --")}`).then((r) => r.json());
    assert.equal(r.total, 0);
    assert.equal(r.sort, "university");
    assert.equal((await fetch(`${BASE}/api/data/rows?id=nope`)).status, 404);
    assert.equal((await fetch(`${BASE}/api/data/rows?id=cpi`)).status, 404);
  });

  await test("CSV download and download-all workbook", async () => {
    const res = await fetch(`${BASE}/api/data/csv?id=load`);
    assert.match(res.headers.get("content-disposition"), /load\.csv/);
    const lines = (await res.text()).trim().split("\n");
    assert.equal(lines[0], "university,state,year,eftsl_domestic,eftsl_overseas,eftsl_total");
    assert.equal(lines.length, 1 + 170);
    const all = await fetch(`${BASE}/university-data.xlsx`);
    assert.equal(all.status, 200);
    assert.ok((await all.arrayBuffer()).byteLength > 1e6);
  });

  if (LIVE) await test("API payload: the raw ABS CPI response (live)", async () => {
    const r = await fetch(`${BASE}/api/data/api?id=cpi`).then((r) => r.json());
    assert.equal(r.status, 200);
    assert.match(r.text, /^DATAFLOW,.*TIME_PERIOD,OBS_VALUE/);
  });

  await test("chat refuses made-up history roles", async () => {
    const { checkChat } = await import("./server.js");
    const saved = { ...process.env };
    process.env.ANTHROPIC_API_KEY = "test";
    try {
      assert.equal(checkChat({ message: "hi", history: [{ role: "system", content: "x" }], browser: "z" }, "1")[0], 400);
      assert.equal(checkChat({ message: "hi", history: "nope", browser: "z" }, "1")[0], 400);
    } finally {
      process.env = saved;
    }
  });

  if (LIVE && process.env.ANTHROPIC_API_KEY) {
    await test("chat streams tool calls then an answer (live API)", async () => {
      const text = await fetch(`${BASE}/api/chat`, { method: "POST", body: JSON.stringify({ message: "How much does the University of Canberra spend per student?" }) }).then((r) => r.text());
      const events = text.trim().split("\n").map((l) => JSON.parse(l));
      const tools = events.filter((e) => e.type === "tool");
      const answer = events.find((e) => e.type === "answer");
      const used = new Set(tools.map((t) => t.tool));
      for (const t of ["get_finance", "get_student_load", "calculate"]) assert.ok(used.has(t), `expected ${t}, got ${[...used]}`);
      assert.ok(answer && /34,4(16|15)/.test(answer.text), `answer should say $34,416: ${answer?.text}`);
    });
  } else {
    await test("chat without API key gives a clear error", async () => {
      const r = await fetch(`${BASE}/api/chat`, { method: "POST", body: JSON.stringify({ message: "hi" }) });
      assert.equal(r.status, 503);
    });
  }
} finally {
  srv.kill();
  console.log(`\n${passed}/${total} passed${LIVE ? "" : " (offline; LIVE=1 adds the live ABS and chat checks)"}`);
  if (total === 0 || passed < total) process.exitCode = 1;
}
