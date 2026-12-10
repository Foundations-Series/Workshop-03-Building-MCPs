# Building MCPs: an open data MCP server

This is the MCP server from Building MCPs, a Foundations Series workshop (Canberra, December 2026) presented by Harshil Siyani. It lets an AI answer questions about Australia's 43 universities from public government data, one small tool per file, and shows every step it takes.

It's a teaching example, not a finished product. Copy it, change it to fit your data, and test it before you rely on it.

| Folder or file | What it holds |
|---|---|
| [`Building-MCPs-public-vfinal.pdf`](Building-MCPs-public-vfinal.pdf) | The slides from the session |
| The root | The MCP server, the chat page, the data page and the tests. See "How it works" below. |
| [`workshop/`](workshop/) | The session itself: the slides as a web page, talking points, run sheet, and the [exercise sheet](workshop/exercise-sheet.pdf) and [menu card](workshop/menu-card.pdf) as PDFs to print |
| [`AGENTS.md`](AGENTS.md) | The rules for coding agents (and people) working on this repo |

## Before you use this

- **Workshop demo only.** It's a teaching example, not a product. It isn't supported, and its numbers aren't official statistics.
- **The hosted site comes down in late December 2026,** about two weeks after the session: the chat page, the MCP address, the data page and the presenter pages. The chat page runs on a capped key and can stop sooner. The code stays here, so run your own copy (see "Run it yourself").
- **Public data only.** Don't connect agency, client or personal data to this server, or to your copy, without your organisation's approval. Whatever a tool returns goes to the AI company.
- **Personal accounts only.** Add the connector to a personal AI account, not a work one, and remove it when you're done.
- **Not maintained after the workshop.** Fork it rather than depend on it. Security problems: see [`SECURITY.md`](SECURITY.md).

## Use it

Add this address as a custom connector in an AI app that supports MCP, on a personal account (in Claude: Settings → Connectors → Add custom connector). Don't add third-party connectors to a work account unless your admin has approved them.

```
https://open-data-mcp.vercel.app/mcp
```

Then ask things like:

- How much does the University of Canberra spend per student?
- Which ACT university spends more per student, and by how much?
- Open the explorer for NSW universities

No AI app at work? https://open-data-mcp.vercel.app does the same in a browser and shows every tool call. https://open-data-mcp.vercel.app/data has every table to search, sort and download, no Excel needed.

The hosted chat runs on a capped API key for the workshop. The whole hosted site comes down in late December 2026 (see below). Remove the connector from your AI app when you're done with it.

## What's in it

| Data | From | Years |
|---|---|---|
| University income, spending, cash and assets | Department of Education, Finance Publication | 2019–2024 |
| Student load (EFTSL), domestic and overseas | Department of Education, Table 4.3 | 2021–2024 |
| Staff and onshore students | Department of Education, Appendix 2.02 | 2015–2024 |
| First-year attrition | Department of Education, Table 15.3 | 2014–2023 |
| HECS debt by postcode (officially HELP) | ATO Taxation Statistics, Table 6B | 2022–23 |
| Consumer Price Index (the API example) | ABS Data API, fetched live | 2010 to latest |


## How it works

An MCP server is a list of tools. Here there's one tool per file, so the AI takes the same steps a person would with the spreadsheets: `find_university`, `get_finance` (the spending file), `get_student_load` (the student numbers file) and `calculate`. `get_staff`, `get_dropout_rate` and `get_hecs_debt` read three more files. `open_explorer` opens an interactive explorer inside the chat (MCP Apps).

Each tool has a name, a description the AI reads, the inputs it needs, and a function that runs here, on the server. The AI reads the descriptions, picks a tool, and gets real numbers back. It never sees the code. It does see everything a tool sends back, so only connect data the AI company is allowed to see.

```
AI app  →  /mcp  →  tools.js, files.js  →  data/universities.db
```

| File | What it does |
|---|---|
| `files.js` | The tools: one per file, plus `calculate` |
| `tools.js` | The server: registers the tools and the explorer |
| `datasets.js` | Every dataset: source, download link, and how the data page shows it |
| `server.js` | The web handler: `/mcp` for AI apps, `/` the chat page, `/data` the data page, `/presenter` the workshop links (slides, notes, print sheets) |
| `chat.js` | The chat page's AI loop, calling the same tools |
| `views/explorer.html` | The explorer that opens in the chat (MCP Apps) |
| `build-data.js` | Downloads the public files, builds the database and the "Download all" workbook |
| `workshop/` | Slides, talking points, run sheet, exercise sheet, menu card and the presenter's link page |
| `test.js` | The offline tests, plus the live ones behind `LIVE=1` |
| `dev/agent-guard.sh` | Blocks coding agents from deploying, pushing to `main` or reading keys |

## Run it yourself

Needs Node 24. `make help` lists every command.

```
make setup      # npm ci: exact versions from the lock file
make up         # http://localhost:3000, MCP at http://localhost:3000/mcp
make check      # lint, secret scan and the offline tests: the same gate CI runs
```

The database (`data/universities.db`) is committed, so it works straight after cloning. `make data` downloads the public spreadsheets again (about 12 MB) and rebuilds it.

To try the tools without an AI, use the MCP Inspector: `npx @modelcontextprotocol/inspector@latest` (keep it up to date: older versions had a security hole), choose Streamable HTTP, and paste the MCP address. The local server only listens on your own machine.

The chat page needs an Anthropic API key: copy `.env.example` to `.env` (or export `ANTHROPIC_API_KEY`) and put a spend limit on the key. Everything else runs without one. `make test-live` adds the checks that call the ABS API and the real chat.

`make check` needs `gitleaks` (`brew install gitleaks`). On macOS, `gmake` (GNU Make 4) is recommended; the targets also work with the built-in `make`.

### Working on it

- `AGENTS.md` has the rules for coding agents, and they're worth reading as a person too: what not to "clean up", and what to run before saying something works.
- Pull requests run `make check` on GitHub. Deploys to the live site are by hand.

### Rules from real mistakes

- **Deploy from this folder.** `vercel deploy --prod` from the folder above fails with "No entrypoint found".
- **After a rehearsal, put the `VERSION 2` and `DEMO` comments back and deploy**, or the room starts on version 2. `make smoke` lists the live tools: version 1 has 8.
- **The API key only lives in the Vercel project's environment.** Never in a file.

## Add your own tool

Each tool is a name, a description, its inputs and a function. From `files.js`:

```js
get_finance: {
  description: "Read one university's row from the spending file…",
  input: { university: z.string(), year: z.number().int().min(2019).max(2024).default(2024) },
  run({ university, year }) { return db.prepare("SELECT … FROM uni_finance WHERE uni = ? AND year = ?").get(…); },
},
```

Add another entry in the same shape, restart, and the AI can use it.

`files.js` also has three more tools inside a `VERSION 2` comment: `get_all_finance`, `get_all_student_load` and `rank`. Delete the two `VERSION 2` lines to switch them on. That's the fix shown in the session.

## Use it on your own data

1. Load your spreadsheet into SQLite. Export it as CSV, then `sqlite3 data/mine.db ".import --csv mine.csv mine"`.
2. Write one tool in the shape above that queries it. Write the description for the AI: say what question it answers and what the numbers mean.
3. Test it in the Inspector, and check one number by hand.

Before you connect anything that isn't public: the tool results go to the AI company's model. Check the data's classification, where the server runs, who can call it, whether calls are logged, and whether there's an approved model for that data. This demo has no sign-in, because it's public data, and doesn't store questions; the host and the AI provider keep their standard logs. A real one at an agency would sit behind your normal sign-in and log every call.

Prefer Python? The official MCP Python SDK has FastMCP, which uses the same idea: a decorated function per tool.

## Caveats

These are public figures, not official statistics from this project. University finances are the Department of Education's adjusted statements, built for comparison, so they won't always match a university's annual report. Check anything that matters against the source: every tool says where its numbers come from.

## Security

See `SECURITY.md`. Public data only; no sign-in.

## Licence

MIT
