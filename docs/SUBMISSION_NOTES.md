# Proofr Assignment — Tally Submission Notes & Launch Checklist

Ready-to-paste answers tailored for the Proofr submission form (`https://tally.so/r/KplXXz`), grounded directly in our codebase and measured benchmarks.

---

## Tally Field 1: "Your database and founder-email approach"

> Copy and paste the text below directly into the Tally form:

I curated a Zod-validated database (`src/data/startups.json`) of **40 real Indian startups and 62 founders/CTOs** across **10 sectors** (Fintech, DevTools, AI, Consumer AI, SaaS, Consumer, Quick-Commerce, Career-Tech, Infrastructure, HealthTech) and all major stages (6 Seed, 7 Series A, 7 Series B, 18 Growth, and 2 iconic Bootstrapped teams — Zerodha & Cutshort). Every record was sourced strictly from public surfaces (YC directory, company websites/careers pages, public funding/product announcements, founder interviews) with zero ToS scraping and zero private personal emails, selected for high engineering bar, founder-led velocity, and concrete product hooks.

For founder emails, Reach combines **work-domain pattern generation** (`first@domain` — dominant across Seed–Series B Indian startups — plus `first.last@domain`, `flast@domain`, etc.) with **live, read-only DNS verification** (`MX`, `SPF`, `DMARC`, mail-provider detection, and catch-all heuristics) built directly into `/api/verify-email` and `scripts/verify-emails.ts` at **$0 cost**. Running our benchmark across all 40 startups (`docs/verification-sample.json`) returned **40/40 (100%) valid MX records in 3.87s** (median 284ms) — **90% Google Workspace (36/40)**, **7.5% Microsoft 365 (3/40)**, **2.5% Proofpoint (1/40)**, with **97.5% SPF** and **97.5% DMARC** coverage.

Because read-only DNS cannot prove mailbox existence or solve the 30–50% Google Workspace/M365 catch-all wall (and naive self-hosted SMTP hits Port 25 blocks and Google `4.7.28` throttling), our recommended production architecture is a **3-tier cached waterfall**: free local DNS + GitHub public-commit OSINT ($0) → **MillionVerifier** (~$3–$4 for initial pattern checks) → **BounceBan** (~$1.50–$2 *only* on the ~350–400 catch-all domains), delivering **~$5–$8 per 1,000 verified founders** at **<2–3% bounce rate** (vs. $16–$28/1k for turnkey APIs like Hunter/Prospeo/Apollo/Findymail). Because founder emails are cached per domain and shared across candidates, verification cost amortizes to fractions of a cent per active user.

---

## Tally Field 2: "Optional: beyond the product"

> Copy and paste the text below directly into the Tally form:

Mapped nailed transparent 1.0 networking UX for finance students, but Indian startup recruiting unlocks a much bigger product and business wedge for Proofr:

1. **Live Signal-Triggered Outreach:** Move beyond static founder bios by ingesting weekly GitHub releases, YC/VC funding rounds, founder X/podcast threads, and new engineering job posts — alerting candidates when a startup ships something matching their proof-of-work *this week*.
2. **Warm-Intro & 2nd-Degree Alumni Graph:** In India's startup hubs, a 2-line warm intro converts 5–10× better than cold email. An opt-in peer/alumni graph (college batch, past company, Proofr community) lets Reach surface warm intro paths before falling back to cold outreach.
3. **Deliverability-First Gmail/Outlook OAuth + Auto-Reply Detection:** Send directly from the candidate's own inbox ($0 SMTP cost, native threading, higher deliverability) with daily send caps, shared bounce suppression, and smart Day 5 / Day 12 follow-ups that auto-stop the moment a founder replies.
4. **Outcome-Driven Ranking Flywheel:** Learn from real reply and interview rates which shared hooks and proof-of-work angles convert Seed vs. Series B founders, turning static heuristics into a proprietary reply-optimized re-ranker.
5. **The Proofr Consumer-to-B2B Wedge:** Pure B2C job-search tools churn the moment a user gets hired. Offering Reach free to ambitious engineers generates high-intent, verified proof-of-work talent signals (shipped projects, stack depth, founder engagement) that startups will pay Proofr to tap into as a curated founding-talent network.

Under the hood, this scales cleanly on Postgres + `pgvector` hybrid retrieval, BullMQ/Trigger.dev enrichment queues, a globally cached domain/mailbox registry, and strict Gmail CASA / India DPDP Act (2023) compliance — keeping projected infra unit costs around **~$0.04/MAU at 10,000 MAUs**.

---

## Kartik's Final Launch & Submission Checklist

### 1. Push Repository to GitHub
```bash
cd /home/kartik/computer_science/cold/profr
git status
# Create a new public repo on GitHub (e.g., reach-proofr) and push:
git remote add origin https://github.com/<your-username>/<repo-name>.git
git branch -M main
git push -u origin main
```

### 2. Deploy 1-Click on Vercel (Zero Env Vars Needed)
1. Go to [vercel.com/new](https://vercel.com/new) and import your GitHub repo.
2. Leave **Framework Preset** as `Next.js` and **Environment Variables** completely empty (Zero-Key Mode works out of the box!).
3. Click **Deploy**.
4. Smoke-test the live URL:
   - [ ] Switch between the 3 sample personas (*Aarav*, *Diya*, *Rohan*) on **Background**
   - [ ] Upload a real PDF resume and confirm extracted facts populate cleanly
   - [ ] Filter **People** by Sector/Stage/City and open a **Founder Profile Drawer**
   - [ ] Open the **Split-Screen Email Studio**, toggle all 4 tones, and verify the **Grounded Facts** strip + 4 quality checks
   - [ ] Click **Send Safe Test** using your own email (e.g., `test@example.com`) and open the returned **Ethereal live preview URL**
   - [ ] Confirm entering the founder's startup domain (e.g., `pratyush@sarvam.ai`) is **blocked (403)** by the safety guardrail
   - [ ] Open **Email Lab** and run a live DNS check on a founder domain (e.g., `sarvam.ai`)
   - [ ] Export the **Outreach** tracker as CSV/JSON

### 3. Publish Methodology Google Doc
1. Open [docs.new](https://docs.new) and title it: `Reach (Proofr) — Methodology & Engineering Judgment`.
2. Open [`docs/METHODOLOGY.md`](METHODOLOGY.md), render or copy its Markdown into Google Docs (Google Docs supports **Edit → Paste from Markdown** when "Enable Markdown" is toggled on under *Tools → Preferences*).
3. Double-check all **9 required headings** appear in exact order:
   1. `Approach`
   2. `Data sourcing`
   3. `Email-finding method`
   4. `Matching and personalisation`
   5. `Tools and AI used`
   6. `Tech stack and architecture`
   7. `Costs`
   8. `Limitations and trade-offs`
   9. `Beyond the product (brownie points)`
4. Click **Share → General access → Anyone with the link (Viewer)** and test the link in an Incognito browser window.

### 4. Submit Tally Form (`https://tally.so/r/KplXXz`)
- [ ] Live Vercel deployment URL
- [ ] Public GitHub repository URL
- [ ] Public Google Doc link (verified in Incognito)
- [ ] Paste **Tally Field 1** ("Your database and founder-email approach") from above
- [ ] Paste **Tally Field 2** ("Optional: beyond the product") from above
