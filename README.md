# Reach — Indian Startup Founder Outreach

> A Mapped-inspired cold-emailing and founder-matching workspace for ambitious engineers targeting India's top startups — **zero paid API keys required**.

Built for the **Proofr Founding Full-Stack Tech. Internship** assignment, **Reach** translates the transparent, connection-first UX of [Mapped](https://mpped.com) into high-signal, proof-of-work cold outreach tailored for Indian startup founders across Seed, Series A/B, Growth, and Bootstrapped teams.

---

## Live Feature Highlights

- **Zero-Friction CV Onboarding & Transparency Card (`Background`):** Drag-and-drop any PDF, TXT, or Markdown resume (≤5 MB) parsed locally via `unpdf`, edit extracted skills/education/companies/projects, or switch between **3 one-click realistic Indian builder personas** (*Aarav Sharma — IIT Delhi / Consumer AI*, *Diya Menon — NIT Surathkal / Ex-Razorpay & Flipkart*, *Rohan Kulkarni — BITS Pilani / Ex-Postman DevTools*).
- **Curated Indian Startup & Founder Roster (`People`):** **40 real Indian startups** and **62 real founders/CTOs** across 10 sectors (Fintech, DevTools, AI, Consumer AI, SaaS, Consumer, Quick-Commerce, Career-Tech, Infrastructure, HealthTech), ranked transparently via a **5-dimension deterministic matching model** (`Education /22`, `Past Company /22`, `Skills & Stack TF-IDF /32`, `Interests /14`, `Role/Stage/Location /10`).
- **Split-Screen Grounded Email Studio:** Draft builder-direct emails across **4 tones** (`builder`, `alumni`, `product-hook`, `concise`) alongside the founder's live fact-check drawer, an auditable **Grounded Facts** provenance strip (`user` vs. `founder`), and **4 real-time quality checks** (Shared Hook, Concise Length, Zero Buzzwords, Clear CTA).
- **Live Read-Only DNS Email Verification Lab (`Email Lab`):** Generates ranked corporate email patterns (`first@domain`, `first.last@domain`, `flast@domain`, etc.) and executes live read-only `MX`, `SPF`, and `DMARC` checks using Node `node:dns/promises` — preloaded with our real measured benchmark across all 40 startup domains (`docs/verification-sample.json`: **40/40 valid MX in 3.87s at $0**).
- **Outreach Pipeline Tracker (`Outreach`):** Track founders across `Drafted` → `Test Sent` → `Replied` → `Interviewing` → `Archived`, manage follow-up dates and notes, and export your full tracker to **JSON** or **CSV** in one click.
- **Zero-Key Mode + Optional Upgrades:** Runs 100% locally with zero API keys by default; optionally plug in local **Ollama** (`llama3.2`), a **BYOK** OpenAI-compatible LLM (Groq/OpenAI/Gemini), or personal **SMTP** in Settings.

---

## Zero-Key Quickstart

```bash
# 1. Install dependencies
npm install

# 2. Start the local dev server (zero env vars or API keys needed)
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) — the workspace loads immediately with a sample profile, 62 ranked founders, live DNS verification, and Ethereal test-email sending ready to go.

### Verification & QA Commands

```bash
npm test                # Run 63 unit tests across 7 Vitest suites
npm run typecheck       # Strict TypeScript check (tsc --noEmit)
npm run verify:emails   # Re-run live read-only DNS MX/SPF/DMARC benchmark on all 40 startups
npm run build           # Production Next.js build verification
```

---

## Built-In Safety Guardrail (Never Emails Real Founders)

Reach enforces an **unbypassable server-side safety guardrail** inside `src/lib/mailer.ts` (`validateSafeTestRecipient`) before opening any SMTP connection:

1. **Explicit `testMode: true` required:** Requests without explicit test-mode confirmation are rejected with HTTP `403`.
2. **Target startup domain hard-blocked:** Any recipient address matching the target startup's domain (or any subdomain) is unconditionally blocked.
3. **Known founder emails hard-blocked:** Any address matching an inferred or known founder email is unconditionally blocked.
4. **Zero-Config Ethereal Live Preview:** With no SMTP configured, `POST /api/send-test` automatically creates a free [Ethereal Email](https://ethereal.email) test account, delivers a real MIME message tagged with `[Proofr Test · <Startup>]` and header `X-Proofr-Test-Mode: true`, and returns a clickable **live preview URL** so evaluators can inspect the exact rendered email safely.

---

## Project Structure

```text
profr/
├── docs/
│   ├── METHODOLOGY.md            # Full 9-section methodology doc (ready for Google Docs)
│   ├── SUBMISSION_NOTES.md       # Ready-to-paste Tally form answers & launch checklist
│   └── verification-sample.json  # Measured live DNS benchmark across all 40 startup domains
├── scripts/
│   └── verify-emails.ts          # CLI script for read-only MX/SPF/DMARC benchmarking
├── src/
│   ├── app/
│   │   ├── page.tsx              # SSR entry hydrating startups, founders & DNS report
│   │   └── api/                  # 6 Zod-validated Node.js API routes
│   ├── components/               # Mapped-inspired workspace UI (4 views + drawers/modals)
│   ├── data/
│   │   └── startups.json         # 40 curated Indian startups & 62 founders/CTOs
│   └── lib/
│       ├── types.ts              # Zod domain schemas & TypeScript contracts
│       ├── data-loader.ts        # Validated dataset loader & directory filters
│       ├── cv-parser.ts          # Local PDF (unpdf) + section-aware heuristic CV extractor
│       ├── matcher.ts            # 5-dimension explainable TF-IDF + canonical overlap scorer
│       ├── email-generator.ts    # Grounded 4-tone composer + optional Ollama/BYOK upgrade
│       ├── email-quality.ts      # Real-time anti-buzzword, length, hook & CTA linter
│       ├── email-verifier.ts     # Pattern generator + read-only DNS MX/SPF/DMARC verifier
│       ├── mailer.ts             # Hardcoded safety guardrail + Ethereal / SMTP test sender
│       ├── sample-profiles.ts    # 3 one-click Indian engineer personas
│       ├── storage.ts            # Browser localStorage persistence + JSON/CSV export
│       └── __tests__/            # 7 Vitest suites (63 automated unit tests)
└── .env.example                  # All optional env vars (none required)
```

---

## API Routes

All routes run on the Node.js runtime (`export const runtime = "nodejs"`) and validate inputs with Zod:

| Method & Route | Purpose |
| :--- | :--- |
| `GET /api/startups` | Returns the curated 40-startup / 62-founder roster with optional `sector`, `stage`, `city`, and `q` filters plus dataset stats. |
| `POST /api/parse-cv` | Accepts `multipart/form-data` (PDF/TXT/MD ≤5 MB) or JSON raw text + overrides; returns structured `UserProfile`. |
| `POST /api/match` | Scores and ranks all 62 founders against a `UserProfile` across 5 transparent dimensions with optional filters. |
| `POST /api/generate-email` | Generates a fact-grounded cold email draft (`builder`, `alumni`, `product-hook`, `concise`) with provenance facts & quality checks. |
| `POST /api/verify-email` | Generates ranked founder email patterns and performs live read-only DNS `MX`, `SPF`, and `DMARC` checks. |
| `POST /api/send-test` | Enforces the hardcoded recipient safety guardrail and delivers a tagged test email via Ethereal (default) or user SMTP. |

---

## Optional `.env.local` Configuration

**No environment variables are required to run Reach.** Copy `.env.example` to `.env.local` only if you want to enable optional external providers (or configure them per-browser inside the **Settings** modal):

```env
# Optional: Local Ollama LLM for enhanced drafting (falls back safely to local engine)
OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_MODEL=llama3.2

# Optional: Bring-Your-Own-Key (BYOK) OpenAI-compatible API (Groq, OpenAI, Gemini, etc.)
LLM_API_BASE_URL=https://api.groq.com/openai/v1
LLM_API_KEY=
LLM_MODEL=llama-3.3-70b-versatile

# Optional: Personal SMTP for test delivery (omit to use zero-config Ethereal preview URLs)
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=
SMTP_PASS=
SMTP_FROM="Your Name <you@example.com>"
```

---

## Documentation & Benchmarks

- **Methodology Document (Google Doc ready):** [`docs/METHODOLOGY.md`](docs/METHODOLOGY.md) — covers Approach, Data Sourcing, Email-Finding Method & Cost/1k Analysis, Matching & Personalisation, Tools & AI Used, Tech Stack & Architecture, Unit Economics at 1k/10k MAU, Limitations & Trade-Offs, and Beyond the Product.
- **Live DNS Verification Benchmark:** [`docs/verification-sample.json`](docs/verification-sample.json) — raw measured MX, SPF, DMARC, mail provider, and latency results across all 40 Indian startup domains.
- **Submission Notes & Launch Checklist:** [`docs/SUBMISSION_NOTES.md`](docs/SUBMISSION_NOTES.md) — concise Tally submission responses and deployment steps.
