# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- Single-VM production deployment: `docker-compose.prod.yml` overlay with a Caddy reverse
  proxy (`deploy/Caddyfile`) for automatic HTTPS, no published ports besides 80/443, and
  restart policies on every service.
- Free default chat model: an open-weights model on a free OpenAI-compatible host
  (`openai/gpt-oss-120b` on Groq by default), configured with `FREE_MODEL_API_KEY`,
  `FREE_MODEL_BASE_URL` and `FREE_MODEL_ID`.
- Bring-your-own-key: an *API keys* panel in the chat page. Keys stay in the browser and
  are sent per request; the server never stores them.

### Changed
- Paid chat models (Claude, GPT, Gemini) no longer use the operator's keys unless
  `CHAT_SHARE_SERVER_KEYS=true`, so a public deployment cannot run up the operator's bill.
- README deployment section now documents the single-VM setup only, with a live demo link
  and Oracle Cloud firewall notes.

### Removed
- The chat login (signup, login, settings pages, JWT sessions and the free-run quota),
  which arrived by merging the `dev` branch. The demo is meant to work without an account;
  the free default model and bring-your-own-key already cover cost control. A new
  migration drops the `users` table; `JWT_SECRET_KEY`, `ADMIN_*` and `FREE_RUNS_PER_USER`
  are no longer read.

### Removed
- `render.yaml`: the Render free tier slept when idle and expired its database, so the demo
  moved to a single always-on VM.

### Fixed

## [0.1.0] - 2026-08-16

### Added
- Initial release: document ingestion, retrieval, and an MCP server exposing the
  knowledge base to AI agents, with a chat UI backed by Anthropic, OpenAI, and
  Google models.
