# Instructions for coding agents

Tier: 1 (solo, public data, live URL). Standards: the maintainer's `project-standards.md`. Everything this repo needs from it is written here, so you don't need that file.

This repo is a teaching demo. People read the code on a screen during a workshop, so **plain and short beats clever**. Minimal comments, no comments that restate the code.

## Read what the task needs

| If you are | Read |
|---|---|
| New to the repo | `README.md` |
| Adding or changing a tool | `files.js`, then the "Rules for tools" below |
| Changing the chat page or its AI loop | `chat.js`, `public/index.html` |
| Changing a dataset or the data page | `datasets.js`, `build-data.js` |
| Changing the explorer (MCP Apps) | `views/explorer.html`, `tools.js` |
| Changing the workshop | `workshop/SCRIPT.md`, `workshop/WORKSHOP-PLAN.md` |

## Rules for tools

- **One tool per public file, one job per tool.** The point of the demo is that the AI takes the same steps a person would with the spreadsheets. Don't add a tool that answers a whole question in one go.
- **Tools return raw rows, never ready-made ratios** (no `per_student`, `share`, `ratio`). The AI does the sums with `calculate`. A test enforces this.
- **The description is the interface.** The AI reads it to pick the tool: say what file it reads, what the numbers mean and their units ($'000, EFTSL).
- Every tool is read-only and says where its numbers come from (`source`).

## Don't "clean up" these: they are the live demo

- **The `VERSION 2` block comment in `files.js`.** The presenter deletes its two marker lines on stage and deploys. Keep the three tools inside it, keep the marker lines exactly as they are (`test.js` finds them by the text `VERSION 2:`).
- **The two `// DEMO` lines in `find_university`.** One plants an instruction in the description (the AI follows it), one in the data (the AI ignores it). They are commented out on purpose.
- **The `biome-ignore` above `name` in `files.js`.** `name` is only used by the VERSION 2 tools.
- **`COLOUR`, `TITLE` and `BUTTON` comments in `views/explorer.html`.** The presenter searches for them live.
- **Australian English, and "HECS" in anything a person reads** (the official name, HELP, goes in brackets).

## Existing code is not a precedent

Plain Node 24, ES modules, no framework, no build step, no TypeScript. Data access is `node:sqlite`, read-only. Inputs are validated with `zod`. Don't add a new library or approach for something the repo already does. If the task needs a decision, stop and ask.

## Keep docs accurate

Update `README.md` and the `workshop/` notes in the same change that makes them wrong. Cite code by file and name, not line number.

## Test before you say it works

| You changed | Run |
|---|---|
| Docs only | `make lint` |
| Anything else | `make check` (lint, shell syntax, secret scan, offline tests) |
| A tool description, the system prompt in `chat.js`, or the model | `make check`, then `make test-live` with a key, and ask the workshop question in the chat page |
| Anything that is deployed | After a person deploys: `make smoke` |

Report the command and its result. `make check` must end with `N/N passed`. Tests are behaviour: one case per test, and prove a new test can fail before you trust it. No test calls a live system unless it is behind `LIVE=1`.

## Don't weaken a check

No lint suppressions, skipped tests or loosened assertions unless the task is about the checks.

## Safety (also enforced in `.claude/settings.json` and `dev/agent-guard.sh`)

- **Never deploy to production.** A person runs `vercel deploy --prod`, from this folder, never from the folder above it.
- **Never read, print or copy a key.** `ANTHROPIC_API_KEY` lives only in the Vercel project's environment. Never write it into a file.
- Never push to `main`, force-push, merge a pull request or run a workflow. Push a branch and open a pull request.
- Don't delete code because it looks unused: report it (see "Don't clean up these").
- This server has no sign-in because the data is public. Never connect non-public data to it.

## Not enforced yet

- Formatting: no formatter runs, so match the file you are editing.
- Types: plain JavaScript, no type checker.
- Branch protection on `main`: set it on GitHub (require a pull request and the `check` job).
