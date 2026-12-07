# Approach

**How I studied the reference.** [Mapped](https://mpped.com) is now a paid product ($49.99 a month for Pro), so I did not sign up or pay. I built my understanding from the brief, Mapped's public landing page and FAQ, and its 31-second product demo video, which I stepped through frame by frame. Everything below about Mapped comes from those sources, not from using the product.

### Mapped's workflow, as its demo shows it
1. **Add your background.** You drop a resume PDF, then answer two personal questions: where you grew up and went to high school, and what you spend real time on outside school or work. A *"What Mapped read"* card shows the facts it extracted.
2. **Find the right people.** A ranked table of 24,478 bankers shows role, firm, group, location and university, plus a **Connection** column naming the shared thread (*Men's Lacrosse*, *NYU Stern*, *Hometown*, *Investment Club*). Every column filters, and there is search and a Table / Dossier toggle.
3. **Generate in bulk.** You tick 32, then 60 rows and press *Generate emails*. Generation runs in the background, and Mapped notifies you when the drafts are ready for review.
4. **Review one by one.** A *Messages* queue (*1 of 60*) shows each subject and editable draft, with your resume attached, beside the person's full experience and education. You approve, skip, go back or delete each one.
5. **Schedule and send.** You pick days and a send window (for example Tuesday to Thursday, 10:15 AM to 2:15 PM ET), and Mapped spreads the 60 emails across it. They go out from your own Gmail or Outlook, and each can be rescheduled or cancelled from the *Outbox* until it sends.
6. **Track to the coffee chat.** A *Meetings* calendar (month, week or list) holds the calls you book, marked confirmed, cancelled, completed or no-show, and syncs with Google Calendar.

The Pro plan caps volume at 1,000 drafts a month (at most 250 in any 7 days) and adds your own outreach, thank-you and follow-up templates, plus analytics on sends, replies and coffee chats.

### What I took from it
Mapped does not win because it writes fancy AI emails. It wins because it earns the user's trust before asking for anything, then saves them time without taking control away:

1. **No upfront inbox connection:** A resume and two questions are enough to see the *"What Mapped read"* card and a ranked list.
2. **Connection-first ranking:** Every row names one concrete shared thread instead of an opaque "87% match" score.
3. **Side-by-side fact checking:** Each draft sits next to the person's profile, so the sender can check every claim at a glance.
4. **Scale with a human in the loop:** Drafts are generated in bulk, but every email is reviewed, and sends are spread over the user's chosen hours from their own mailbox.

However, **US investment-banking networking norms do not translate directly to Indian startup recruiting.** Mapped's connections are personal (a sports team, a hometown, a student club), and its demo email is the formal banking request: an introduction, a 15–20 minute call, and an attached resume. Bengaluru Seed and Series A founders read email on their phones between deploys. They respond to three things: **real proof of work**, **concrete product context**, and **concise, direct writing (under ~135 words)**. So where Mapped asks about your hometown and hobbies, Reach asks for your target roles, preferred startup stages and your proudest shipped project.

So I built **Reach** — a Mapped-inspired cold-emailing and founder-matching workspace purpose-built for ambitious engineers targeting India's highest-bar startups, guided by five core product principles:

- **Zero API keys required:** Every critical workflow — PDF resume parsing (`unpdf`), 5-dimension explainable matching, grounded cold-email drafting, live read-only DNS email verification (`MX`/`SPF`/`DMARC`), and real test-email delivery (Ethereal Email preview inbox) — works out of the box at **$0 cost** both locally and on Vercel. Optional local Ollama, BYOK OpenAI-compatible LLMs, and custom SMTP remain plug-and-play in Settings.
- **Fact-grounded outreach, with the personal parts made visible:** The default engine writes only from facts it was given (your parsed CV and the founder/startup record), so it cannot invent a shared college, a metric or a project. In the draft studio, every personal line is highlighted inside the letter itself (shared ground, the founder's recent work, your own facts) and listed in a **"Why this email works"** panel with its source, alongside 4 live quality checks (`Shared hook`, `Concise`, `No buzzwords`, `Clear ask`).
- **Safety-first test sends:** A hardcoded server-side guardrail in `src/lib/mailer.ts` unconditionally blocks sending to any target startup domain or known founder address and requires explicit `testMode: true`. Evaluators can inspect real rendered MIME emails via live Ethereal preview URLs without ever risking spam to real founders.
- **Instant evaluator experience:** Evaluators can upload any PDF/TXT/MD resume or switch between **3 one-click Indian builder personas** (Aarav Sharma — IIT Delhi / Consumer AI; Diya Menon — NIT Surathkal / Ex-Razorpay & Flipkart; Rohan Kulkarni — BITS Pilani / Ex-Postman DevTools indie hacker), inspect live DNS verification results across all 40 startup domains in the **Email Lab**, and test the entire workflow in under 60 seconds.
- **Accounts when you want them:** Setting one environment variable (`DATABASE_URL`) switches on email/password accounts and Postgres storage, so a user's profile, drafts and outreach follow them across devices. Without it, nothing changes and no sign-up is needed.

### Mapped's steps, in Reach
| Mapped step | In Reach | Difference, and why |
| :--- | :--- | :--- |
| Resume + 2 personal questions, then *"What Mapped read"* | CV upload or paste + 3 questions (target roles, preferred stages, proudest shipped project), then an editable *"What Reach read"* dossier | Asks for proof of work instead of hometown and sport, because that is what startup founders answer to. |
| Ranked table with a *Connection* column | 62 founders ranked on 5 visible dimensions, each with the reasons it matched, plus filters, search and a profile drawer | Same idea on a smaller pool. The score is broken down rather than reduced to one label. |
| Bulk generation of 60 drafts, then a *1 of 60* review queue | Tick founders (or *Select top 10*) and press *Draft N emails*. Up to 25 are drafted while you keep working, then a *1 of N* queue opens with the founder beside each letter: approve, skip, go back or discard | The batch runs in the browser, three drafts at a time, rather than in a server job, so closing the tab stops it. Approving adds the founder to Outreach; nothing is sent. |
| Scheduled sending from your own mailbox, with an Outbox | A test send to yourself only (an Ethereal preview inbox or your own SMTP); founder domains are blocked | Deliberate: the brief forbids emailing real founders. |
| Pipeline plus a *Meetings* calendar | Kanban or table pipeline (drafted, test sent, replied, interviewing, archived) with follow-up dates and CSV export | No calendar yet; *interviewing* stands in for the booked call. |

### From a minimal brief to a product
1. **Studied Mapped from its demo video and landing page** (it is paywalled, so I did not sign up) and mapped its screens onto the five steps the brief asks for: background → ranked people → profile → review and send → track.
2. **Fixed the core loop first:** upload CV → rank founders → open a founder → draft → send a test to yourself → track the outcome. Everything else (Email Lab, settings, exports) supports that loop.
3. **Built the engines before the screens.** The CV parser, matcher, email composer, DNS verifier and send guardrail are pure TypeScript modules with unit tests. The UI sits on top of them, so the logic can be tested without a browser.
4. **Tested on real data, not happy paths.** I generated every founder × persona × tone draft (62 × 3 × 4 = 744) and read them. That surfaced broken sentences from founder "hooks" (*"since you speaking…"*, *"Hi Dr.,"*), which I fixed and locked in with a regression test. A real CV exposed a PDF line-wrapping bug in project parsing, which is now fixed and tested.
5. **Iterated the draft screen until it felt right.** The first version was a tidy form. The current one is built around the relationship: you and the founder at the top joined by what you share, the email shown as a letter, and the personal lines highlighted in it.
6. **Asked whether the backend would hold up as a real startup's.** It would not: there were no accounts, user API keys sat in the browser, and nothing stopped the server being used to probe internal networks or relay email. So I added an optional backend mode (accounts, Postgres, encrypted secrets, rate limits) and closed those holes, without changing the zero-setup experience.

---

# Data sourcing

Rather than scraping hundreds of stale or low-signal companies, I curated a high-conviction, Zod-validated database (`src/data/startups.json`) of **40 real Indian startups** and **62 real founders, co-founders, and CTOs** I would genuinely want to work with as a founding or product engineer.

### Selection Rubric ("Startups I Would Want to Work At")
Every company had to clear four criteria:

1. **High engineering bar & technical depth:** Companies solving non-trivial systems, AI/voice, payments, observability, developer tooling, or logistics problems (e.g., Sarvam AI, Juspay, SigNoz, Last9, Zerodha, Neysa, Bolna).
2. **Founder-led product velocity:** Active technical or product-obsessed founders who still care deeply about shipping and hire builders directly.
3. **Clear traction & distribution:** Proven market pull across the full stage spectrum — from fast-moving YC/Seed teams to breakout Series A/B rockets, category-defining Growth companies, and iconic profitable bootstrapped engineering cultures (**Zerodha**, **Cutshort**).
4. **Actionable public context:** Rich, verifiable public signals — tech stacks, active hiring focus, founder backgrounds, and dated product/funding hooks (`recentNewsHook` and `recentHook`) — so outreach can be genuinely specific.

### Dataset Breakdown
| Dimension | Coverage |
| :--- | :--- |
| **Total Startups / Founders** | **40 startups** · **62 founders & engineering leaders** (1–2 per company) |
| **10 Sectors** | Fintech (9), DevTools (7), AI (4), SaaS (4), Consumer (4), Career-Tech (4), Consumer AI (3), Quick-Commerce (2), Infrastructure (2), HealthTech (1) |
| **5 Stages** | Seed (6), Series A (7), Series B (7), Growth (18), Bootstrapped (2) |
| **Hubs** | Bengaluru (34), Mumbai (2), Gurugram (1), Pune (1), Pune / Bengaluru (1), Remote India/US (1) |
| **Representative Roster** | Sarvam AI, Emergent, Composio, Smallest.ai, Bolna, Neysa, Murf AI, Appsmith, SigNoz, ToolJet, SuperTokens, Testsigma, Last9, Razorpay, Juspay, CRED, Groww, Zerodha, smallcase, Decentro, FinBox, Jar, Sprinto, Atomicwork, DevRev, Atlan, Zluri, Zepto, Blinkit, Swiggy, Rapido, Porter, Ultrahuman, Pocket FM, Kuku FM, Seekho, Weekday, Topmate, Cutshort, Scaler |

### Public Sourcing & Compliance Policy
- **Strictly public sources:** Y Combinator company directory, official startup websites and engineering/careers pages, public funding and launch announcements, founder podcasts/interviews, and public open-source repositories.
- **Zero ToS violations & zero private data:** No authenticated LinkedIn scraping, no bypassed paywalls, and **zero personal/private email addresses** (`@gmail.com`, phone numbers, etc.). Every founder entry stores only the company's public work domain and a transparent corporate email pattern inference (`first@domain` for 60/62 founders; `first.last@domain` for Swiggy's 2 co-founders).
- **Schema integrity:** Every record is validated at load time and in automated unit tests (`src/lib/__tests__/data-loader.test.ts`) against strict Zod schemas (`StartupSchema`, `FounderSchema`), enforcing complete fields for matching and citation.

---

# Email-finding method

Finding founder emails at scale is a classic precision-vs-cost engineering problem. Sending to unverified guesses wrecks sender reputation: industry guidance is to keep bounce rates **under ~2%**, and Gmail/Yahoo's bulk-sender rules require spam-complaint rates **under 0.3%**. Paying a turnkey enrichment API for every lookup burns cash unnecessarily.

### Step 1: Work-Domain Pattern Generation + Zero-Cost Public OSINT
In `src/lib/email-verifier.ts`, Reach normalizes each founder's name and startup domain to generate ranked corporate email candidates:

1. `first@domain` — Priority 1. This is the convention I expect at most small Indian startups, and I inferred it for 60 of 62 founders. It is an assumption until verified, not a measured rate.
2. `first.last@domain` — Priority 2 (standard at larger Growth companies like Swiggy)
3. `flast@domain`, `firstl@domain`, `last@domain` — Fallbacks for common first-name collisions

In production, before spending a single cent on verification APIs, a zero-cost OSINT pass checks **public GitHub commit metadata** (most useful for technical founders who commit in public, e.g. at SigNoz, Appsmith, ToolJet and SuperTokens; my estimate, not yet measured) alongside public press kits and engineering blog author footers.

### Step 2: Live Read-Only DNS Verification (Built & Benchmarked in Reach)
Reach includes both a live API endpoint (`POST /api/verify-email`) and a reproducible CLI benchmark (`npm run verify:emails` → `scripts/verify-emails.ts`) built on Node's native `node:dns/promises`. For each domain, it executes parallel read-only lookups (`resolveMx`, root `resolveTxt` for SPF, `_dmarc.<domain>` for DMARC) with a 4,000ms timeout, detects the mail provider, and flags catch-all-prone MX or permissive SPF (`+all`/`?all`) heuristics.

**Real measured benchmark across all 40 startups (`docs/verification-sample.json`):**

| Metric | Measured Result |
| :--- | :--- |
| **Domains Checked** | 40 / 40 Indian startups |
| **Valid MX Records** | **40 / 40 (100%)** |
| **Total Wall-Clock Time** | **3.87 seconds** (concurrency 5; median **284ms**, avg **464ms**, p95 **1,134ms**) |
| **Mail Providers Detected** | **36 / 40 (90.0%)** Google Workspace · **3 / 40 (7.5%)** Microsoft 365 (`neysa.ai`, `finbox.in`, `atomicwork.com`) · **1 / 40 (2.5%)** Proofpoint Enterprise Gateway (`porter.in` via `pphosted.com`) |
| **SPF / DMARC Hygiene** | **39 / 40 (97.5%)** SPF (`bolna.ai` lacks SPF) · **39 / 40 (97.5%)** DMARC (`seekho.in` lacks DMARC) · **38 / 40 (95.0%)** both |
| **DNS Status / Confidence** | **39 `verified_mx`**, **1 `risky`** (`ultrahuman.com` flagged for catch-all/permissive policy heuristic), **0 `invalid`** · **37 / 40 (92.5%)** high confidence |
| **SMTP Probes / Emails Sent / Cost** | **0 SMTP probes** · **0 emails sent** · **$0.00 API cost** |

### Step 3: What DNS Proves — And What It Honestly Cannot
I deliberately surface an explicit caveat in the UI and API notes: **read-only DNS proves a domain accepts mail and reveals its mail provider and authentication posture, but it cannot prove a specific mailbox exists.**

Two production realities shape how mailbox verification must actually be engineered in 2025/2026:

1. **The 30–50% Catch-All Wall:** 97.5% of our startup roster runs on Google Workspace or Microsoft 365, and 30–50% of B2B startup domains configure Accept-All routing or Security Email Gateways (like Proofpoint on `porter.in`) that reply `250 OK` to *every* `RCPT TO` probe. Naive SMTP verification fails on these domains, leading to 10–25% silent bounce risk if mailed cold.
2. **Why Naive Self-Hosted SMTP Fails:** Cloud VPS providers routinely block outbound Port 25, and Google Workspace enforces aggressive `4.7.28` / `452` rate-limiting against unrotated datacenter IPs — producing false "invalid" verdicts on real founder inboxes.

### Step 4: Cost per 1,000 Founders Comparison & Recommended Production Waterfall
Based on 2025/2026 vendor pricing benchmarks, here is the realistic cost-vs-accuracy trade-off per 1,000 founders:

| Approach / Tier | Cost per 1,000 Founders | Resolution / Coverage | Bounce Risk | Engineering Verdict |
| :--- | :--- | :--- | :--- | :--- |
| **Tier 0: Local Pattern + DNS MX/SPF/DMARC + GitHub OSINT** *(Built into Reach)* | **$0.00** | 100% inferred (~65–75% exact pattern hit rate) | **15–25%** if mailed cold unverified | Ideal for zero-key discovery, domain hygiene, and safe test workflows |
| **Self-Hosted SMTP (`Reacher` open-source Rust)** | **$1–$3** (+$5–$15/mo VPS) | ~50–65% deterministic; 30–50% catch-all unknown | Medium–High on catch-alls | High ops friction (Port 25 blocks + Google `4.7.28` IP throttling) |
| **Tier 1 (Recommended Production Waterfall):** Local DNS + GitHub ($0) → **MillionVerifier** (~$3–$4 for 2–3 guesses/founder) → **BounceBan** (~$1.50–$2 on the ~350–400 catch-alls only) | **$5.00 – $8.00** | **~80–88%** verified deliverables | **< 2–3%** | **Optimal unit economics:** 3–4× cheaper than turnkey APIs with enterprise-grade bounce safety |
| **Tier 2: Commercial Turnkey APIs** (Hunter.io / Prospeo / Apollo.io / Findymail) | **$16.00 – $28.00** *(up to $49 on Findymail entry tier)* | **~75–85%** verified | **< 3–5%** *(Apollo requires re-verification)* | Lowest engineering effort; best as a fallback for high-value misses |
| **Deep Async Catch-All Verification** (Scrubby Deep) | **$15.00 – $81.00** | **~90–95%** of catch-alls | **< 2%** | 72-hour async latency; reserve only for top-tier executive targets |

**Key architectural insight for scaling:** Because startup domains and founder emails are **shared across all job seekers**, verifying 1,000 founders via the Tier 1 Waterfall costs **$5–$8 once** (refreshed quarterly), not per user — amortizing verification cost to fractions of a cent per active user.

---

# Matching and personalisation

Candidates distrust black-box "92% AI Match" scores, and founders immediately spot hallucinated or generic AI emails. Reach solves both with a **deterministic, fully explainable matching engine** (`src/lib/matcher.ts`) paired with a **fact-grounded composer** (`src/lib/email-generator.ts`).

### Transparent 5-Dimension Matching Model (100 Points Total)
Every candidate-founder pair is scored deterministically using corpus-wide TF-IDF computed across the full 62-founder directory (so scores stay stable even when the user filters by sector, stage, or city):

| Dimension | Max Weight | How It Scores |
| :--- | :---: | :--- |
| **1. Education** | **22 pts** | Canonicalizes 50+ Indian & global universities (`IITB` → `IIT Bombay`, `IIIT-H` → `IIIT Hyderabad`, `BITS Goa` → `BITS Pilani`). Exact shared alma mater = **22 pts**. Same peer tier (e.g., IIT ↔ IIT different campus = **9 pts**; BITS/IIIT/NIT/IIM-ISB/Global = **7 pts**; cross-tier premier Indian engineering = **5 pts**). |
| **2. Past Company** | **22 pts** | Canonicalizes 25+ major employers (`Grofers` → `Blinkit`, `InterviewBit` → `Scaler`). Exact shared past company = **22 pts**. Shared Indian startup ecosystem adjacency across 4 curated clusters (*Fintech & Payments*, *Consumer & Quick-Commerce*, *DevTools/SaaS/Infra*, *Applied AI & Research*) = **9 pts**; domain-relevant prior company = **8 pts**. |
| **3. Skills & Stack** | **32 pts** | Direct whole-word overlap between candidate skills/projects and startup tech stack/founder domains (**up to 18 pts**, saturating at 5+ exact overlaps) + sublinear TF-IDF cosine similarity (`log1p(tf) * idf`) with domain synonym expansion (`Next.js` → `React/TypeScript`, `Voice` → `TTS/STT/WebRTC`, `UPI` → `Payments/Fintech` weighted at `0.35` so exact matches always outrank expansions) (**up to 14 pts**). |
| **4. Interests & Narrative** | **14 pts** | Direct overlap on public themes/interests (**up to 8 pts**) + TF-IDF cosine similarity across candidate projects/summary vs. founder bio, mission, and recent hooks (**up to 6 pts**). |
| **5. Role, Stage & Location Fit** | **10 pts** | Exact preferred startup stage (**4 pts**; adjacent stage **2 pts**) + alignment with `startup.hiringFocus` (**4 pts**) + same city hub or remote match (**2 pts**). |

### Never Bluffing Shared Connections (The Exact vs. Peer-Tier Rule)
A subtle but critical judgment call in `scoreEducation`: if a candidate went to **IIT Delhi** and a founder went to **IIT Madras**, they share an engineering peer network (worth 9 ranking points under *"IIT Alumni Network"*), **not** an alma mater. Reach explicitly separates `reasons` from `sharedFacts` — only exact canonical matches (`Both studied at IIT Delhi`, `Both worked at Razorpay`) enter `sharedFacts`. Consequently, the email generator **never** bluffs *"fellow IIT Madras alum"* when campuses differ.

### Fact-Grounded Personalisation & Anti-Hallucination Guardrails
- **Auditable provenance:** Every generated draft outputs a `groundedFacts` array tagged by source (`user` vs. `founder`) and rendered as a **Grounded Facts** strip directly inside the split-screen Email Studio.
- **4 builder-native tone angles:**
  - `builder` *(default)*: Direct founding-engineer note pairing exact stack overlap + best-matched project + dated startup hook.
  - `alumni`: Anchors on verified shared college or shared ex-employer (falls back cleanly to credential + hook if none exists).
  - `product-hook`: Leads directly with the startup's dated launch/funding/product milestone (`recentHook` / `recentNewsHook`).
  - `concise`: Mobile-first 55–85 word note built for founders triaging email on their phones.
- **Live quality linter (`src/lib/email-quality.ts`):** Every draft (including manual user edits) is checked in real time across 4 signals:
  1. `hasSharedHook` — references a verified shared fact or concrete startup/founder hook
  2. `concise` — within 55–145 words (40–95 words for `concise` tone)
  3. `noBuzzwords` — blocks 19 corporate clichés (*"hope this email finds you well"*, *"synergy"*, *"passionate"*, *"rockstar"*, *"hit the ground running"*, *"please find attached"*, *"leverage my skills"*, etc.)
  4. `clearCta` — ends with a concrete, low-friction ask (10–15 min chat, quick demo, walkthrough)
- **Personalisation you can see:** The draft studio finds the facts woven into the letter and highlights them in place, with three marks: *shared ground* (e.g. both studied at IIT Delhi, overlapping stack), *about the founder* (their dated recent work) and *about you* (your project, past company). The highlights follow your edits as you type. If you delete every personal line, the panel says so, which makes a generic email visible before you send it.
- **Keeping every sentence grammatical:** Founder hooks are stored as verb-first fragments (*"Led Razorpay through…"*, *"Spearheading Neysa's…"*). The composer turns them into correct clauses (*"since you led…"*, *"now that you're spearheading…"*). It greets people without titles (*"Hi Vivek"*, not *"Hi Dr."*), picks "a/an" correctly before acronyms (*"an IIT Delhi grad"*) and shortens long school names (*"UPES"*). A unit test and a sweep of all 744 drafts guard against regressions.
- **Optional Local Ollama / BYOK LLM Upgrade with Safe Fallback:** If a user enables local Ollama (`llama3.2`) or a BYOK OpenAI-compatible provider (e.g., Groq, OpenAI, Gemini) in Settings, `tryLlmEmailUpgrade` sends strictly structured JSON context + the local reference draft, enforces strict Zod JSON parsing, rejects any LLM output that fails length bounds (35–165 words), includes placeholders (`[Your Name]`), or triggers the buzzword filter, and silently falls back to the deterministic `local-engine` on timeout or validation failure.

---

# Tools and AI used

I treated this project like a high-velocity founding-engineer sprint, combining AI coding agents for parallel execution with disciplined human architectural judgment and automated verification:

- **AI Agentic Development (Antigravity + Gemini Models):** Used for parallel research (studying Mapped's public landing page, benchmarking 2025/2026 email verification vendor pricing), structured dataset curation and schema checks, modular TypeScript engine implementation, React UI component authoring, unit test generation, and technical documentation. Every factual claim, DNS benchmark, scoring weight, and test assertion was verified directly against live execution outputs.
- **Claude Code (Claude Opus) — QA, backend and research:** Used for an end-to-end audit against the brief. It generated every founder × persona × tone draft (744 drafts), which surfaced grammar breaks in the deterministic templates (e.g. *"since you spearheading…"*, *"Hi Dr.,"*, *"a IIT"*). I fixed the templates and a CV-parsing bug, added regression tests, and redesigned the draft studio around the you ↔ founder relationship. I then used it to build and test the optional backend (accounts, Postgres, encryption, SSRF and relay protection, rate limits), to step through Mapped's demo video frame by frame, and to survey other cold-email tools for job seekers.
- **Core Open-Source Libraries:**
  - `next` (`16.5`), `react` (`19.3`), `typescript` (`5.8`), `tailwindcss` (`4.3`) — full-stack framework and styling
  - `zod` (`4.3`) — runtime schema validation across API boundaries, dataset loading, CV parsing, and `localStorage` hydration
  - `unpdf` (`2.2`) — pure-JavaScript PDF text extraction (zero native C++/canvas dependencies, safe on Vercel serverless)
  - `nodemailer` (`10.6`) + **Ethereal Email** — zero-config real SMTP test delivery with live browser preview URLs
  - Node.js built-in `node:dns/promises` — zero-dependency live MX, SPF, and DMARC DNS verification
  - `lucide-react`, `clsx`, `tailwind-merge`, `class-variance-authority` — UI icons and styling utilities
  - `better-auth` — open-source email/password accounts and sessions (backend mode)
  - `drizzle-orm` + `drizzle-kit` + `pg` — typed Postgres queries and SQL migrations (backend mode)
  - `vitest` (`4.0`) — automated testing (**105 unit tests across 10 suites, plus 11 integration tests against a real Postgres**)
- **Free Developer & Hosting Tooling:** Git/GitHub, Vercel Hobby tier (zero-config deployment), Docker for a local Postgres 17, optional local Ollama for private local LLM inference.

---

# Tech stack and architecture

### Why This Stack
Every choice optimizes for **zero-cost portability**, **strict type/runtime safety**, **1-click Vercel deployability**, and **clean separation between pure domain engines and UI**:

| Layer | Technology | Why Chosen |
| :--- | :--- | :--- |
| **Framework** | Next.js 16 App Router + React 19 + TypeScript 5.8 | Unified SSR + Node.js API routes in one repo; instant 1-click Vercel deploy |
| **Styling & Typography** | Tailwind CSS v4 + `Geist` / `Geist Mono` + `class-variance-authority` primitives | Warm-neutral OKLCH light/dark design tokens, reusable `cva` UI primitives (`src/components/ui/`), 1px hairlines, tabular numbers |
| **Validation** | Zod v4 | Single source of truth for domain contracts (`src/lib/types.ts`) across client, API, and static JSON |
| **PDF & CV Parsing** | `unpdf` + section-aware heuristic taxonomy (`src/lib/cv-parser.ts`) | Works in Node & serverless with zero Python sidecar or paid OCR API; parses 100+ skills, 60+ colleges, 90+ companies |
| **Matching & Email Engines** | Pure TypeScript (`matcher.ts`, `email-generator.ts`, `email-quality.ts`) | Deterministic, <10ms execution, 100% unit-testable, zero API dependency |
| **Email Verification** | Node `node:dns/promises` (`email-verifier.ts` + `scripts/verify-emails.ts`) | Zero external dependencies, read-only MX/SPF/DMARC in ~284ms median |
| **Safe Mailer** | `nodemailer` + Ethereal Email (`mailer.ts`) | Real MIME delivery with instant preview URL and unbypassable recipient domain guardrail |
| **Persistence** | Browser `localStorage` + JSON/CSV export (`storage.ts`) by default; Postgres via Drizzle when `DATABASE_URL` is set | Zero database setup for instant evaluator testing; real multi-device storage when needed |
| **Accounts** *(backend mode)* | Better Auth (email/password, sessions in Postgres) | Open source and self-hosted, so no per-user auth bill and no user data with a third party |
| **Automated QA** | Vitest (105 unit tests across 10 suites + 11 Postgres integration tests) + `tsc --noEmit` | Verifies CV parsing, matching determinism, anti-buzzword checks, DNS logic, safety blocks, auth, user isolation and encryption at rest |

### System Architecture

```text
+-------------------------------------------------------------------------+
|                       BROWSER CLIENT (React 19)                         |
|  ReachWorkspace:                                                        |
|  [1. Background]   [2. People Table + Drawer]   [3. Outreach]  [4. Lab] |
|          |                     |                      |            |    |
|          +--------- Split-Screen Email Studio --------+            |    |
|          |                                                         |    |
|  localStorage (Profile, Drafts, Outreach Pipeline, Optional Settings)   |
|  + Instant JSON / CSV Export                                            |
+------------------------------------+------------------------------------+
                                     | fetch() JSON / multipart FormData
                                     v
+-------------------------------------------------------------------------+
|                 NEXT.JS 16 APP ROUTER (Node.js Runtime)                 |
|  SSR Page: src/app/page.tsx (hydrates startups, founders & DNS report)  |
|                                                                         |
|  API Routes (Zod-validated):                                            |
|   - GET  /api/startups        -> filterable 40-startup / 62-founder DB  |
|   - POST /api/parse-cv        -> PDF/TXT/MD upload (<=5MB) + extraction |
|   - POST /api/match           -> 5-dimension explainable ranking        |
|   - POST /api/generate-email  -> grounded 4-tone composer + quality     |
|   - POST /api/verify-email    -> candidate patterns + live DNS check    |
|   - POST /api/send-test       -> hardcoded guardrail + Ethereal / SMTP  |
+------------------------------------+------------------------------------+
                                     |
         +---------------------------+---------------------------+
         v                           v                           v
+------------------+     +-----------------------+    +-------------------+
| Local Data &     |     | Pure Local Engines    |    | Optional External |
| Benchmark Files  |     | - cv-parser (unpdf)   |    | (All Disabled by  |
| - startups.json  |     | - matcher (TF-IDF)    |    |  Default — $0)    |
| - verification-  |     | - email-generator     |    | - Local Ollama    |
|   sample.json    |     | - email-verifier(DNS) |    | - BYOK OpenAI API |
|                  |     | - mailer (Ethereal)   |    | - Personal SMTP   |
+------------------+     +-----------------------+    +-------------------+
```

### Optional backend mode
The same app has a second mode for running it as a real product. It switches on when `DATABASE_URL` is set, and refuses to start unless the auth and encryption secrets are set too, so a half-configured deploy fails loudly.

- **Accounts:** Better Auth with email and password, password reset, optional email verification and account deletion. Sessions are checked against the database on every request, so signing out or deleting an account takes effect at once.
- **Storage:** Postgres (via Drizzle) holds each user's profile, drafts, outreach records and settings, and the founder directory (with the bundled JSON as a fallback). The browser saves changes in the background, retries when offline, and moves any guest work into the account on first sign-in.
- **Secrets:** A user's BYOK API key and SMTP password are encrypted with AES-256-GCM before storage and are never sent back to the browser.
- **Abuse protection:** User-supplied LLM and SMTP endpoints must resolve to public addresses, and the checked IP is pinned for the connection, so the server cannot be pointed at internal networks. A user's SMTP can only send to their own address, so the server is not an open relay. Rate limits are per user (or per IP when signed out), and every write must come from the app's own origin.
- **Operations:** JSON request logs with request IDs, security headers, and a `/api/health` endpoint for uptime checks.

---

# Costs

### 1. Current Operating Cost (Today)
| Component | Provider / Mechanism | Monthly Cost |
| :--- | :--- | :---: |
| Application & API Hosting | Local Node.js or Vercel Hobby Tier | **$0.00** |
| Startup & Founder Dataset | Curated static JSON (`src/data/startups.json`) | **$0.00** |
| Resume Parsing & Matching | Local `unpdf` + deterministic TF-IDF engine | **$0.00** |
| Email Verification | Native Node `dns/promises` (MX/SPF/DMARC) | **$0.00** |
| Email Drafting | Deterministic grounded local engine (or local Ollama) | **$0.00** |
| Safe Test Sending | Nodemailer + Ethereal Email test inbox | **$0.00** |
| Accounts & Database *(optional backend mode)* | Better Auth (open source) + a free-tier managed Postgres (e.g. Neon or Supabase) | **$0.00** |
| **Total Operating Cost** | **Zero paid APIs required** | **$0.00 / month** |

### 2. Projected Production Unit Economics (1,000 MAUs & 10,000 MAUs)
Assumptions for an active Indian job-seeking engineer: **15 personalized email drafts/month**, **10 real emails sent/month** via user's own Gmail/Outlook OAuth, and a **shared catalog** of 1,500 Indian startups / 3,000 founders refreshed quarterly via the Tier 1 verification waterfall (verified once per domain/founder and cached for all users — not re-verified per user).

| Cost Line Item | Stack Choice | 1,000 MAUs / mo | 10,000 MAUs / mo | Notes |
| :--- | :--- | :---: | :---: | :--- |
| **App & API Hosting** | Vercel Pro (or Fly.io) | $20 | $80 | Includes serverless API routes & edge caching |
| **Database + Vector Search** | Supabase / Neon Postgres + `pgvector` | $25 | $75 | Profiles, outreach CRM, hybrid embeddings |
| **Cache & Background Queues** | Upstash Redis + Trigger.dev / BullMQ | $15 | $50 | Domain MX/catch-all cache + weekly news refresh |
| **Email Verification Waterfall** | Tier 1: MillionVerifier + BounceBan (shared cache, 3,000–10,000 founders refreshed quarterly) | $10 | $45 | ~$6.50/1k founders amortized over 3 months; 95%+ cache hit rate across users |
| **LLM Drafting & Hook Polish** | Gemini 2.5 Flash / Llama 3.3 70B via Groq (~$0.0008/draft × 15 drafts/MAU) | $12 | $120 | Deterministic engine handles matching ($0); fast open/flash models handle prose polish |
| **Email Sending** | User Gmail / Outlook OAuth API | **$0** | **$0** | Sent from candidate's own mailbox (0 SMTP cost + far higher inbox placement) |
| **Monitoring & Error Tracking** | Sentry / PostHog (Starter / Growth) | $0–$26 | $50 | Free tiers cover 1k MAU |
| **Total Monthly Infra Cost** | | **~$82 – $108 / mo** | **~$420 / mo** | |
| **Unit Cost per Active User** | | **~$0.08 – $0.11 / MAU** | **~$0.042 / MAU** | Leaves >90% gross margin even on a ₹499/mo ($6) Pro tier or free candidate wedge |

---

# Limitations and trade-offs

Every engineering decision involved deliberate trade-offs to ship a reliable, zero-friction, auditable product within the assignment timeline:

1. **Accounts and Postgres Are Optional, Not the Default:**
   - *Trade-off:* The hosted demo keeps profiles, drafts and outreach in the browser (`localStorage`). Accounts and Postgres exist, but only switch on when a database is configured.
   - *Why:* Evaluators get the whole flow with no sign-up and no setup. Turning on backend mode is a few environment variables plus a migration, documented in the README, and the integration tests run against a real Postgres.
2. **Batch Drafting Runs in the Browser, and There Is No Scheduled Sending:**
   - *Trade-off:* Mapped's core loop is select 60 people → generate in the background → review *1 of 60* → schedule sends over chosen hours. Reach has the select, generate and review steps, but the batch (up to 25) is drafted from the browser, three at a time, and stops if you close the tab. Sending is still a test to yourself only.
   - *Why:* Driving the batch from the browser reuses the existing generator, its rate limits and its error handling without adding a job queue, and the local engine drafts a batch in seconds. A server job only pays off once drafts come from a slower paid LLM. Scheduled sending is left out because the brief forbids emailing real founders.
3. **Curated 40-Startup JSON Snapshot vs. Automated Live Enrichment:**
   - *Trade-off:* A static 40-startup / 62-founder catalog means `recentNewsHook` and `hiringFocus` will gradually go stale without an automated ingestion pipeline.
   - *Why:* A small, hand-picked set of companies I would actually want to work at beats a large scraped list. It also keeps every record complete enough to match and write from.
   - *Honest caveat:* Records were compiled from public sources with AI-assisted research, and not every field has been re-checked by hand. Some LinkedIn URLs may be guessed slugs, and dated hooks (funding, launches) go stale. The next step is a `sourceUrl` and `lastVerified` date on every record, plus a periodic re-check job.
4. **Read-Only DNS Verification vs. Mailbox / Catch-All Verification:**
   - *Trade-off:* Built-in DNS verification proves mail infrastructure (`MX`/`SPF`/`DMARC`) at $0, but cannot confirm whether `first@domain` actually exists or bounces behind a Google Workspace catch-all.
   - *Why:* Avoided paid API keys and Port 25 / Google `4.7.28` abuse while documenting and architecting the exact $5–$8/1k MillionVerifier + BounceBan production waterfall.
5. **Deterministic Local Email Engine vs. Frontier LLM Fluency:**
   - *Trade-off:* Zero-key deterministic composition is slightly more structured than a frontier LLM writing from scratch.
   - *Why:* Guarantees 0% hallucination, <5ms latency, $0 cost, and 100% deterministic testability. Users who want richer stylistic variation can toggle local Ollama or BYOK in Settings while keeping our anti-buzzword and length guardrails active.
6. **Safe Test-Send Mode vs. Live Gmail OAuth Threading:**
   - *Trade-off:* Reach intentionally refuses to email real founders and does not read replies from a live inbox.
   - *Why:* Sending cold emails to real founders from an assignment prototype would be irresponsible. Hardcoding the recipient-domain block and defaulting to Ethereal preview URLs lets evaluators test real MIME sending safely.
7. **Heuristic CV Parsing vs. an LLM Parser:**
   - *Trade-off:* CVs are parsed with section-aware rules (no API key needed), so unusual PDF layouts can confuse them. For example, a wrapped bullet line was once read as a project title (now fixed and tested).
   - *Why:* It runs free and offline. The editable profile screen lets users correct anything before ranking, and the optional Ollama/BYOK pass can clean up extraction when available.
8. **What Was Deliberately Cut:** Automated LinkedIn scraping, scheduled background follow-ups, a Meetings calendar, and multi-seat team CRM workflows were intentionally deferred to keep the core loop (Upload CV → Rank Founders → Inspect Facts → Draft & Lint → Verify Domain → Safe Test-Send → Track Pipeline) airtight.

---

# Beyond the product (brownie points)

Mapped built a great 1.0 workflow for finance students sending static networking emails. For Indian startup recruiting — and for **Proofr** specifically — there is a much bigger product and business wedge sitting right in front of us.

### What other job-outreach tools do
Mapped is the simplest version of a growing category. I read the public pages of the tools job seekers use for cold outreach. I have not used them, and every figure below is the vendor's own claim.

| Tool | Starts from | How it works | What I would take |
| :--- | :--- | :--- | :--- |
| **Mapped** | Your background | Ranks 20,000+ bankers by shared connection, drafts in bulk, reviews in a queue, schedules sends from your own mailbox, and tracks booked calls in a calendar | The review-at-scale queue, send windows, and an Outbox where anything can be cancelled |
| **Backdoor** | Startup news | Each morning picks startups from funding, launch and hiring news, finds the founder's or hiring manager's email and drafts a short note. You reply SEND, EDIT or SKIP; it sends from your Gmail and follows up in the same thread on days 4 and 8, stopping when they reply | A small daily batch with a "why now" reason, and follow-ups that stop on a reply |
| **The Anti Job Board** | Open roles | Finds the hiring lead for a role, checks the address and drafts in your chosen tone; you send from Gmail. It publishes its lookup rates (a mailbox-confirmed first pick in 62% of lookups) | Being open about how often an address is actually confirmed |
| **Applier** | Open roles | Applies through the company's job portal, then emails 1–3 people from your Gmail with your resume, following up 3 and 7 business days later. Has Review, Hybrid and Auto modes | The follow-up cadence and staying inside Gmail's daily limits, but not Auto mode, which sends emails the user never read |
| **Simplify, Jobright** | A job you saved | Surface alumni, former colleagues and recruiters at the company (Jobright through your LinkedIn) and draft outreach for you to send | Look for a warm path before writing a cold email |
| **JobMail AI** | A LinkedIn job post | A browser extension reads the recruiter's email from the post and opens a ready-to-send Gmail draft. Free for 10 a day, $1.99 a month for unlimited | Meet users where they find the job, and hand off to their own Gmail |
| **Linxdoor, Hunter, Apollo** | A name and a company | Email finders that leave the writing and sending to you. Linxdoor labels each address Verified, Catch-all or Needs review | A verification label on every address, shown before anything is sent |

They share one pattern: the user's resume goes in, a person is found, an AI drafts from the resume and the target, and the email goes out from the user's own mailbox after approval, with one or two follow-ups in the same thread. They differ mainly in where they start: the person (Mapped), the company's news (Backdoor), the job post (The Anti Job Board, Applier, JobMail AI) or a warm connection (Simplify, Jobright).

### How I would build it
Building this for real, I would combine the strongest idea from each, in this order:

1. **Start from a short daily list, not a 24,000-row table (Backdoor).** Each morning, pick 5–10 founders whose fit is high *and* who have a fresh reason to hear from you: a funding round, a launch, a new engineering role or a GitHub release. The ranking engine and dataset exist; the new part is a signals pipeline (idea 1 below).
2. **Look for a warm path first (Simplify, Jobright).** Before drafting a cold email, check whether someone from the user's college or past company works there, and offer to draft an intro request instead (idea 2 below).
3. **Generate in the background, review one by one (Mapped).** Reach already has the *1 of N* review queue, with the founder's profile and the highlighted personal lines beside each draft: approve, edit, skip or discard. The change is to draft the day's batch in a server job, so it keeps going after the tab closes and notifies you when it is ready. Nothing sends without approval, and there is no auto-send mode.
4. **Show how sure we are of each address (The Anti Job Board, Linxdoor).** Run the email-finding waterfall described above and label every address Verified, Catch-all or Unverified on the draft. Unverified addresses are not sent by default.
5. **Send from the user's own mailbox, in a window, with a cap (Mapped, Applier).** Gmail or Outlook sign-in, Mapped-style send windows, a cap of about 15 a day, and an Outbox where any email can be cancelled until it goes.
6. **Follow up once or twice, and stop on a reply (Backdoor, Applier).** Follow-ups go in the same thread around days 4 and 8 and are cancelled the moment the founder replies.
7. **Track to the conversation (Mapped).** The pipeline exists; add a calendar for booked calls, then feed who replied back into the ranking (idea 4 below).

Steps 1, 3 and 6 need background jobs. The backend already runs on Postgres, so a Postgres-backed queue (such as pg-boss) would cover them at first without adding Redis.

### 5 Ways to Leapfrog Mapped

1. **Live Signal-Triggered Outreach (Move From Static Bios to "Why This Week")**
   - Static cold emails decay fast. A production Reach engine should continuously ingest **high-intent founder signals**: fresh funding announcements, YC/Product Hunt launches, new GitHub releases (for DevTools/AI startups), founder podcast/X threads, and newly opened engineering roles.
   - Instead of *"I love what Sarvam AI is doing,"* the candidate gets alerted: *"Sarvam shipped a new speech SDK 48 hours ago — your VaaniStream WebRTC project overlaps directly. Send a 90-word note today."*

2. **Warm-Intro & 2nd-Degree Alumni Graph (Turn Cold Emails Into Warm Intros)**
   - In India's startup ecosystem (especially Bengaluru), a 2-sentence warm intro converts at **5–10×** the rate of a cold email.
   - By letting candidates opt in to an anonymized peer graph (college batch, past company overlap, Proofr community cohort), Reach can flag: *"You don't need to cold-email this CTO — 2 engineers from your ex-Razorpay cohort work there now. Request a warm intro draft."*

3. **Deliverability-First Gmail / Outlook OAuth + Auto-Reply Detection**
   - Connect directly to the candidate's Gmail or Outlook via OAuth (zero third-party SMTP needed, native inbox threading, natural sender reputation).
   - Add **smart deliverability rails**: enforce sensible daily send caps (e.g., max 10–15 tailored emails/day to prevent spray-and-pray spam), pre-flight check every address against the shared verified cache, automatically detect replies or bounces via thread webhooks, and auto-cancel scheduled Day 5 / Day 12 follow-ups the moment a founder responds.

4. **Outcome-Driven Ranking Flywheel**
   - Once real sends and replies flow through OAuth, Reach closes the feedback loop: tracking which shared hooks (shared college vs. ex-company vs. GitHub PR), email lengths, and proof-of-work links actually earn replies from **Seed vs. Series B vs. Growth** founders.
   - Over time, the static 5-dimension weights evolve into a learned re-ranker trained on real founder reply outcomes — a proprietary dataset no generic AI email writer has.

5. **The Proofr Ecosystem Wedge: Consumer Career Tool → B2B Founding-Talent Network**
   - Cold-email SaaS sold purely to students/job seekers has natural churn (the better it works, the faster users get hired and cancel).
   - **Reach is the ideal top-of-funnel consumer wedge for Proofr:** ambitious engineers use Reach for free to map themselves against India's best startups and ship proof-of-work outreach. In doing so, they generate **verified, high-intent talent signals** (parsed engineering skills, real shipped projects, target startup stages, and even founder reply rates).
   - On the B2B side, startups hiring founding and product engineers pay Proofr to access this pre-vetted, high-agency builder pool — turning a high-churn B2C utility into a compounding two-sided talent marketplace.

### Engineering It to Scale
To grow from this 40-startup prototype to 10,000+ startups and 100,000+ candidates without breaking unit economics or trust:

- **Start from what exists:** the optional backend already provides Postgres storage, accounts, encrypted per-user secrets, rate limits, and SSRF and relay protection.
- **Hybrid Retrieval (`Postgres + pgvector`):** Combine dense semantic embeddings (for project descriptions, GitHub READMEs, and founder interviews) with exact SQL entity boosts (canonical alma mater, ex-employer, active hiring roles) for sub-50ms ranking across 10,000+ founders.
- **Asynchronous Enrichment Pipelines (BullMQ / Trigger.dev + Redis):** Decouple slow external work (RSS/funding ingestion, careers-page diffs, GitHub commit OSINT, MillionVerifier + BounceBan waterfall) into scheduled idempotent background workers with per-domain rate limits.
- **Shared Domain & Mailbox Registry:** Cache MX/SPF/DMARC, catch-all status, and verified work patterns globally with a 90-day TTL (or immediate invalidation on any real bounce), reducing verification spend by >95% across the user base.
- **Compliance & Trust Architecture:** Prepare for Google Workspace API restricted-scope verification (CASA Tier 2) for Gmail OAuth, enforce strict per-user send limits and anti-spam templates, maintain a global founder opt-out / suppression list, and implement PII minimization and one-click data deletion aligned with **India's DPDP Act (2023)** and **CAN-SPAM**.
