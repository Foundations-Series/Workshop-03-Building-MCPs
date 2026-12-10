# One interface for everything. `make help` lists the targets.
# GNU Make 4+ recommended (macOS ships 3.81: use `gmake`). The targets work on both.
SHELL := bash
.SHELLFLAGS := -euo pipefail -c
.DEFAULT_GOAL := help
LIVE_URL := https://open-data-mcp.vercel.app

help: ## List the targets
	@grep -E '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  make %-10s %s\n", $$1, $$2}'

setup: ## Install exact dependencies from the lock file
	npm ci

up: ## Run locally: chat, data page and MCP server
	node dev.js

lint: ## Bug-finding lint, shell syntax, secret scan
	npx biome lint --error-on-warnings .
	bash -n dev/*.sh
	@command -v gitleaks >/dev/null || { echo "gitleaks is missing: brew install gitleaks" >&2; exit 1; }
	gitleaks dir . --no-banner --redact

test: ## Offline tests: tools, data, pages, chat guards, agent guard
	node test.js

check: lint test ## The gate. CI runs exactly this.

test-live: ## Adds the live ABS API and live chat checks (needs network, and ANTHROPIC_API_KEY for chat)
	LIVE=1 node test.js

smoke: ## Check the live site answers after a deploy
	curl -fsS $(LIVE_URL)/api/health
	@echo
	curl -fsS -X POST $(LIVE_URL)/mcp -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' \
	  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | grep -o '"name":"[a-z_]*"' | sed 's/"name"://' | tr '\n' ' '
	@echo

data: ## Re-download the public files and rebuild data/universities.db
	node build-data.js

.PHONY: help setup up lint test check test-live smoke data
