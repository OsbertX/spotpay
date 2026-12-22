# SpotPay

Centralized payment infrastructure for multiple web applications, starting with Ghana Mobile Money collections.

## Initial scope

- A single backend API for registered client applications.
- Provider adapters for MTN MoMo, Telecel Cash and AT Money.
- Payment state tracking, verification, reconciliation and signed client webhooks.
- A reusable checkout integration for client applications (later milestone).

## Current implementation status

This repository starts with the service foundation and health endpoint. No live payment requests are made yet. Provider credentials and production access must be obtained from each telco before enabling live collections.

## Requirements

- Node.js 20+
- PostgreSQL 16+
- Redis 7+

## Local development

1. Copy .env.example to .env and set local database values.
2. Start dependencies with docker compose up -d.
3. Install dependencies with npm install.
4. Run database migrations with npm run db:migrate.
5. Start the development server with npm run dev.

The API listens on port 4000 by default. Health check: GET /health.

## Safety

Never commit real API keys, merchant credentials, webhook secrets, access tokens, private keys or customer payment data. Use environment variables or a managed secret store. Sandbox and production credentials must be kept separate.

## Direct-to-main workflow

Implementation commits are made directly to main. No feature branches or pull requests are part of this project workflow.
