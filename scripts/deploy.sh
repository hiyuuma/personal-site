#!/bin/bash
# Build and deploy to Cloudflare Pages (direct upload via Wrangler).
# Token is read from ~/.config/cloudflare/api_token (chmod 600, not in repo).
set -euo pipefail
cd "$(dirname "$0")/.."
export CLOUDFLARE_API_TOKEN="$(cat ~/.config/cloudflare/api_token)"
export CLOUDFLARE_ACCOUNT_ID="b1ef5f6cbc0b96b79bb8a2e7b2f1ea73"
python3 scripts/generate_ogp.py
npm run build
~/.local/node_modules/.bin/wrangler pages deploy dist --project-name applied-knowledge-studio --branch main
