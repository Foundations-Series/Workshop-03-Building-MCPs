# Security

## What this is

A teaching demo over **public** Australian government data. It has no sign-in, stores no questions, and every tool is read-only.

- `/mcp`: anyone can call the tools. They only read `data/universities.db`.
- `/api/chat`: the hosted chat page. It uses the maintainer's capped API key, limits message length and rate per browser, and refuses made-up conversation history.
- `calculate` evaluates arithmetic only. Anything other than numbers, `+ - * /` and brackets is refused before it runs.

## If you run your own copy

- Keep your `ANTHROPIC_API_KEY` in `.env` or your host's secret store, never in a file you commit. Put a spend limit on it.
- Everything a tool returns goes to the AI company's model. Only connect data that company is allowed to see. Before connecting anything that isn't public, check its classification, add sign-in, and log every call.
- Keep the MCP Inspector up to date (`npx @modelcontextprotocol/inspector@latest`). Older versions had a security hole.
- Tools that change something (write, send, delete) need a person to approve each call. This repo has none on purpose.

## Reporting a problem

Please don't open a public issue for a security problem. Use GitHub's **Report a vulnerability** button on this repo's Security tab, or contact the maintainer directly. You'll get a reply within a week.
