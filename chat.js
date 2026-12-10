// The web chat: the AI answers using this server's MCP tools, and every step is streamed to the page.
import Anthropic from "@anthropic-ai/sdk";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer } from "./tools.js";

const MODEL = process.env.CHAT_MODEL || "claude-sonnet-5-5";
const MAX_STEPS = 15;
export const MAX_QUESTIONS_PER_HOUR = Number(process.env.CHAT_MAX_PER_HOUR || 20);

const SYSTEM = `You answer questions about Australia's universities using the MCP tools provided. Each tool reads one public file, such as the spending file (get_finance) or the student numbers file (get_student_load).
Work the way a person with the spreadsheets would: find the university, read each file you need, then use calculate for any arithmetic. Never do sums in your head. For any question about the most, least, highest or lowest, put the numbers in order with the rank tool if you have it; never sort in your head.
Before your first tool call, say in one short line what you're about to look up.
Say which files and years you used. Note that the spending file is in thousands of dollars ($'000). If the data can't answer the question, or a term is ambiguous, say so instead of guessing.
If someone wants to explore or browse, open the explorer.
Only answer questions this data can help with. For anything else, say briefly that this chat only covers the university data.
Keep answers short and plain. Australian English.`;

const anthropic = new Anthropic();

// Cache the growing conversation so each step only pays full price for what's new
function cached(messages) {
  const last = messages[messages.length - 1];
  const blocks = typeof last.content === "string" ? [{ type: "text", text: last.content }] : last.content;
  const marked = blocks.map((b, i) => (i === blocks.length - 1 ? { ...b, cache_control: { type: "ephemeral" } } : b));
  return [...messages.slice(0, -1), { ...last, content: marked }];
}

// history is the full API message list, held by the browser between turns
export async function chat({ history = [], message, emit }) {
  const messages = [...history, { role: "user", content: message }];

  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const server = createServer();
  await server.connect(serverSide);
  const mcp = new Client({ name: "web-chat", version: "1" });
  await mcp.connect(clientSide);

  const listed = (await mcp.listTools()).tools;
  const tools = listed.map((t, i) => ({
    name: t.name,
    description: t.description,
    input_schema: t.inputSchema,
    ...(i === listed.length - 1 && { cache_control: { type: "ephemeral" } }),
  }));

  const usage = { input: 0, cache_write: 0, cache_read: 0, output: 0 };
  const answer = (text) => emit({ type: "answer", text, history: messages, usage });
  try {
    for (let i = 0; i < MAX_STEPS; i++) {
      const response = await anthropic.beta.messages.create({
        model: MODEL,
        max_tokens: 4000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
        tools,
        messages: cached(messages),
      });
      messages.push({ role: "assistant", content: response.content });
      const u = response.usage;
      usage.input += u.input_tokens; usage.output += u.output_tokens;
      usage.cache_write += u.cache_creation_input_tokens || 0; usage.cache_read += u.cache_read_input_tokens || 0;
      const text = response.content.filter((b) => b.type === "text").map((b) => b.text).join("\n").trim();

      if (response.stop_reason === "refusal") return answer("The AI declined to answer that one.");
      if (response.stop_reason === "max_tokens") {
        const tried = response.content.filter((b) => b.type === "tool_use").length;
        messages.pop();
        return answer(`**Stopped: too many steps.** The AI tried to ask for ${tried ? `about ${tried}` : "dozens of"} tool calls at once and ran out of room. Each tool reads one row, so a question about every university needs a call per university. The fix is a tool that reads the whole file in one go.`);
      }
      if (response.stop_reason !== "tool_use") return answer(text || "(no answer)");
      if (text) emit({ type: "note", text });

      const uses = response.content.filter((b) => b.type === "tool_use");
      const results = await Promise.all(uses.map(async (u) => {
        const start = Date.now();
        const r = await mcp.callTool({ name: u.name, arguments: u.input });
        const output = r.content.map((c) => c.text ?? "").join("\n");
        emit({ type: "tool", tool: u.name, args: u.input, output, explorer: r.structuredContent?.explorer ? r.structuredContent : undefined, error: !!r.isError, ms: Date.now() - start });
        return { type: "tool_result", tool_use_id: u.id, content: output, is_error: !!r.isError };
      }));
      messages.push({ role: "user", content: results });
    }
    answer(`Stopped after ${MAX_STEPS} rounds of tool calls. Try a narrower question.`);
  } finally {
    await mcp.close();
    await server.close();
  }
}
