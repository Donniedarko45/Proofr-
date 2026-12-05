import { ArrowUpRight, Mail, Sparkles, Terminal } from "lucide-react";

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col justify-center px-6 py-16">
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-8 shadow-xs">
        <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-3 py-1 text-xs font-medium text-[var(--ink-secondary)]">
          <Sparkles className="h-3.5 w-3.5 text-[var(--accent-emerald)]" />
          <span>Proofr · Indian Startup Founder Outreach Workspace</span>
        </div>

        <h1 className="text-3xl font-semibold tracking-tight text-[var(--ink-primary)]">
          Cold outreach built on real shared context.
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[var(--ink-secondary)]">
          Workspace scaffold initialized with Next.js App Router, TypeScript,
          Tailwind CSS, Zod domain schemas, local PDF parsing (unpdf), and
          zero-config Ethereal email transport (nodemailer).
        </p>

        <div className="mt-8 grid gap-4 sm:grid-cols-3">
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-4">
            <Terminal className="h-4 w-4 text-[var(--ink-primary)]" />
            <h2 className="mt-2 text-sm font-medium">Zero Paid API Keys</h2>
            <p className="mt-1 text-xs text-[var(--ink-muted)]">
              Local CV extraction, DNS MX/SPF checks, and deterministic matching.
            </p>
          </div>
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-4">
            <Mail className="h-4 w-4 text-[var(--ink-primary)]" />
            <h2 className="mt-2 text-sm font-medium">Grounded Drafts</h2>
            <p className="mt-1 text-xs text-[var(--ink-muted)]">
              Every line tied to real user and founder facts with quality checks.
            </p>
          </div>
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-4">
            <ArrowUpRight className="h-4 w-4 text-[var(--ink-primary)]" />
            <h2 className="mt-2 text-sm font-medium">Ready for Wave 2</h2>
            <p className="mt-1 text-xs text-[var(--ink-muted)]">
              Domain types, test harness, and Next.js build verified cleanly.
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}
