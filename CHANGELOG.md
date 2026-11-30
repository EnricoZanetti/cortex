# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- Single-VM production deployment: `docker-compose.prod.yml` overlay with a Caddy reverse
  proxy (`deploy/Caddyfile`) for automatic HTTPS, no published ports besides 80/443, and
  restart policies on every service.

### Changed
- README deployment section now documents the single-VM setup only, with a live demo link
  and Oracle Cloud firewall notes.

### Removed
- `render.yaml`: the Render free tier slept when idle and expired its database, so the demo
  moved to a single always-on VM.

### Fixed

## [0.1.0] - 2026-08-16

### Added
- Initial release: document ingestion, retrieval, and an MCP server exposing the
  knowledge base to AI agents, with a chat UI backed by Anthropic, OpenAI, and
  Google models.
