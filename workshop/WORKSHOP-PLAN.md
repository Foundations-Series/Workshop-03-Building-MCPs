# Building MCPs: run sheet

Fri 11 Dec 2026, CBRIN Canberra. 20–40 people, mostly ATO, ABS and Finance. 9:45 to 12:30, one break.

Talking points and timings: `SCRIPT.md`. Slides: `slides/index.html` (open in Chrome, F for full screen, N for notes).

## Flow
1. Intro, what today is, and the route of the morning
2. Meet the data (the two files), then the question
3. By hand: two Excel files, 10 minutes, note the time
4. The same rows as an API (two clickable links), then an MCP server is a menu of tools
5. A tool in code, the server in code, then the Inspector
6. Ask the AI the same question, compare the steps, the same in Claude, summary (10 min → 1 min → 10 sec), where's the AI
7. Break
8. **Fix it:** your break ("most per student"), how you'd do it in Excel, switch on version 2 (delete the two `VERSION 2` comment lines in `files.js`, and the `//` on the two `DEMO` lines in `find_university`), deploy, ask again
9. **Break it:** connect, the menu, pairs (15 min), debrief into can't answer / gives up / misleading. No more fixing.
10. Can a tool trick it?
11. **What's next:** the explorer, make it yours
12. Who builds what, thanks

If running late, cut in this order: make it yours (30, just say it), the server code slide (10), the summary slide (15). Never cut the debrief or the version 2 fix.

## Night before
- [ ] Spend limit on the API key (about $25)
- [ ] Open open-data-mcp.vercel.app/exercise on an agency laptop, check both files download
- [ ] Ask the UC question in the chat page: four tool calls, $34,416
- [ ] Open the explorer in the chat page
- [ ] Add the connector in Claude as **Open Data** on a personal account and ask the UC question
- [ ] Try two of the Break it hints yourself, so you know what the AI does
- [ ] Something small for the best break
- [ ] Inspector starts: `npx @modelcontextprotocol/inspector@latest`
- [ ] Click **1. Spending** and **2. Students** on slide 7
- [ ] The `VERSION 2` comment block and both `DEMO` comments are back in `files.js` and deployed, so the live menu is the 8 tools (`npm test` shows 22 passed)
- [ ] Terminal open in `~/Code/Workshops/AI-CoLab-MCP/community-mcp` (not the folder above it), signed in to Vercel (`vercel whoami`). Rehearse the deploy once from there.
- [ ] Delete the API key after the session

## Print
- Exercise sheet (`exercise.html`): about 25
- Menu card (`menu-card.html`): one per pair, about 20

## Likely questions
- **Is this Copilot?** Copilot chat on its own can't use an MCP server. An agent built in Copilot Studio can, if IT allows MCP connectors.
- **Do I need to code?** Not to design a tool. An AI coding tool gets you a prototype on public data. Agency data needs engineers.
- **Does the AI company see the data?** Yes, everything the tools send back. That's why today is public data only.
- **Is it making the numbers up?** The numbers come from the tools and you can open each call. It can still pick the wrong measure, so check.
- **It couldn't answer my question. Why?** There's no tool for it. Someone has to build each tool; that's the developer's job.
- **How does it know UC means University of Canberra, and which year?** The tool's input says short names work and the year is 2024 if you don't say. `find_university` turns UC into the exact name. Slide 9.
- **Where's the AI in all this?** The tools are plain software. The AI is the orchestrator: it picks the tool, fills in the inputs and does the steps in order. Slide 16.
- **Why four tools, not one?** So you can see the steps. A developer would roll it into one.
- **Can I use this at work?** Ask IT first. Never add third-party connectors to a work account unless approved.
- **Isn't this just an API?** The API stays. MCP is a layer on top that describes the tools so any AI app can use them.
- **What stops someone tricking it?** Slide 28: it follows the tool's description, not instructions hidden in the data. Not a guarantee, so anything that changes data needs a person to approve.
- **Who can call it? Can we charge for it?** This demo has no sign-in because it's public data. A real one adds sign-in, so you know who's calling, can limit how many calls they make, and can bill for it if the data is the product.
- **Why wouldn't the AI just keep the data?** Data changes, so a copy goes stale, and API terms usually say you can't store it. That's a policy question more than a technical one.
- **Who's accountable for a wrong number?** Whoever signs the brief, same as today.
