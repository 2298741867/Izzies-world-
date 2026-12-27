# Izzie's World — Federated AI Rewards Covenant

Full-stack React + Express + Vite application for the **Federated AI Rewards Covenant**, featuring Data-Shapley reward simulation, Byzantine attack testing, hardened Gemini Arbiter endpoints, real server-side token usage telemetry, OpenTelemetry tracing, TensorFlow/LiteRT scoring, and Terraform Cloud Run IaC.

## Features

- **Hardened Arbiter Backend (`server.ts`)**:
  - Protocol Audit (`POST /api/arbiter/audit`) and Dispute Resolution (`POST /api/arbiter/resolve-dispute`) with strict schema/parameter validation, prompt sanitization, `64kb` body limit, per-IP (`20/min`) and global (`120/min`) rate limiting, concurrency caps (`15`), and optional `API_AUTH_TOKEN` / `ALLOWED_ORIGINS` access guards.
  - Real Gemini API token usage tracking (`GET /api/arbiter/usage`) and health probe (`GET /api/health`).
- **Arbiter Settlement & Simulation**:
  - Guards stale dispute rulings, supports flagged node recovery, clamps slashed amounts to node stake, and validates Gemini JSON responses before settlement.
- **Observability, ML & IaC**:
  - OpenTelemetry tracing (`src/telemetry/otel.ts`), TensorFlow/LiteRT scoring (`src/ml/tensorflowEngine.ts`), Web Journeys verification (`journeys/`), and Terraform IaC (`terraform/`).

## Gemini Audit Token Usage

Set `GEMINI_API_KEY` on the server to enable Gemini audits and dispute rulings.
Set `GEMINI_MODEL` to override the default `gemini-3.5-flash-lite`. Never expose the API key in client-side code.

- Audit and dispute responses return `usage` with Gemini's actual `promptTokens`, `outputTokens`, `totalTokens`, `model`, and optional `thinkingTokens`. These are API tokens, not the simulation's COV currency.
- Fallback responses return `usage: null`, `source`, and `fallbackReason`; no counts are invented.
- `GET /api/arbiter/usage` returns `{ promptTokens, outputTokens, totalTokens, calls, model }`. Totals are server-wide, in memory, and reset on restart.

## Prerequisites

- Node.js 22+
- A Gemini API key (`GEMINI_API_KEY`) for live Gemini arbitration (optional; deterministic fallback engines are built in)

## Getting Started

```bash
cp .env.example .env
# Set GEMINI_API_KEY in .env (optionally GEMINI_MODEL, API_AUTH_TOKEN, ALLOWED_ORIGINS, and TRUST_PROXY)
npm install
npm run dev
```

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start development server (`tsx server.ts`) |
| `npm start` | Start server (`tsx server.ts`) |
| `npm run lint` | Run TypeScript typecheck (`tsc --noEmit`) |
| `npm run build` | Build production frontend bundle (`vite build`) |
| `npm run journeys` | Run automated web journeys & verification suite |

## License

Licensed under the [Apache License 2.0](LICENSE). Copyright 2026 Izzuddin Stonewall Slaton.
