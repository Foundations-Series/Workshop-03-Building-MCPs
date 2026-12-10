import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerAppTool, registerAppResource, RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/server";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { z } from "zod";
import { fileTools, explorerData } from "./files.js";

export const db = new DatabaseSync(new URL("./data/universities.db", import.meta.url).pathname, { readOnly: true });


// The explorer view, with its data and the MCP Apps SDK inlined so it works inside the host's sandbox
const sdk = readFileSync(new URL("./node_modules/@modelcontextprotocol/ext-apps/dist/src/app-with-deps.js", import.meta.url), "utf8")
  .replace(/export\s*\{([^}]*)\};?\s*$/, (_, list) =>
    `window.McpApps={${list.split(",").map((p) => { const [a, b] = p.trim().split(/\s+as\s+/); return `${b || a}:${a}`; }).join(",")}};`);
const tools = fileTools(db);

const EXPLORER = readFileSync(new URL("./views/explorer.html", import.meta.url), "utf8").replace("/*__DATA__*/null", () => JSON.stringify(explorerData(db)));
export const EXPLORER_STANDALONE = EXPLORER.replace("/*__APP_SDK__*/", "");
const EXPLORER_APP = EXPLORER.replace("/*__APP_SDK__*/", () => sdk);
const EXPLORER_URI = "ui://universities/explorer.html";

const explorerInput = {
  state: z.enum(["All", "ACT", "NSW", "VIC", "QLD", "SA", "WA", "TAS", "NT"]).optional().describe("Which state to show first"),
  measure: z.enum(["per_student", "spend_m", "students"]).optional().describe("per_student: spending per student. spend_m: total spending, $ millions. students: student load (EFTSL)."),
  year: z.number().int().min(2021).max(2024).optional(),
  highlight: z.array(z.string()).optional().describe("University names to highlight, as find_university gives them"),
};

function asResult(fn) {
  return async (args) => {
    let ok = true, result;
    try { result = await fn(args); } catch (e) { ok = false; result = { error: e.message }; }
    return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }], isError: !ok };
  };
}

export function createServer() {
  const server = new McpServer({ name: "university-data", title: "Open Data", version: "2.0.0" });
  for (const [name, t] of Object.entries(tools)) {
    server.registerTool(name, { description: t.description, inputSchema: t.input, annotations: { readOnlyHint: true, openWorldHint: false } }, asResult(t.run));
  }

  registerAppResource(server, "University explorer", EXPLORER_URI, { description: "Interactive explorer of university spending and students" }, async () => ({
    contents: [{ uri: EXPLORER_URI, mimeType: RESOURCE_MIME_TYPE, text: EXPLORER_APP }],
  }));
  registerAppTool(server, "open_explorer", {
    title: "Open the university explorer",
    description: "Open an interactive explorer in the conversation where the person can filter universities by state, switch between spending per student, total spending and students, and move through the years. Use it when someone wants to explore or browse, rather than get one answer.",
    inputSchema: explorerInput,
    annotations: { readOnlyHint: true, openWorldHint: false },
    _meta: { ui: { resourceUri: EXPLORER_URI } },
  }, async (args) => ({
    content: [{ type: "text", text: `Explorer opened${args.state ? ` for ${args.state}` : ""}. The person can now click through it.` }],
    structuredContent: { explorer: true, ...args },
  }));
  return server;
}
