#!/usr/bin/env bash
# Claude Code PreToolUse hook. Reads the tool call as JSON on stdin.
# Exit 2 blocks the call and tells the agent why. Anything else lets it through.
set -euo pipefail

cmd=$(node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{process.stdout.write(JSON.parse(s).tool_input?.command||"")}catch{}})')

block() { echo "Blocked by dev/agent-guard.sh: $1. A person does this, not an agent." >&2; exit 2; }

case "$cmd" in
  *"vercel"*"--prod"*|*"vercel"*"promote"*|*"vercel"*"rollback"*) block "production deploys" ;;
  *"vercel env"*|*"vercel"*"secrets"*) block "reading or changing deploy secrets" ;;
  *"git"*"push"*"--force"*|*"git"*"push"*" -f"*) block "force-push" ;;
  *"git"*"push"*"main"*|*"git"*"push"*"HEAD:main"*) block "pushing to main" ;;
  *"gh pr merge"*|*"gh repo delete"*|*"gh workflow run"*) block "merging, deleting repos or running workflows" ;;
  *".env"*) [[ "$cmd" == *".env.example"* ]] || block "touching .env files" ;;
  *"ANTHROPIC_API_KEY"*) block "reading or printing the API key" ;;
esac
exit 0
