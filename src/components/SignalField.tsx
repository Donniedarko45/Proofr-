"use client";

import { useEffect, useRef } from "react";

/**
 * The page background: a quiet map of dots behind the workspace.
 *
 * - A dot grid that fades out from the top, with a faint warm glow behind the headline.
 * - Now and then a dot lights up in the signal colour, and sometimes two dots connect
 *   with a line (you <-> a founder), echoing the connection line in the email studio.
 * - On mouse and trackpad, dots near the pointer warm up.
 *
 * Pings only land on bare canvas (never behind cards, text, the navbar or an open
 * dialog). Everything animated is skipped under prefers-reduced-motion, and the
 * pointer halo only runs on fine pointers.
 */

const GRID = 24; // px between dots; must match --field-grid in globals.css
const HALO = 440; // px, size of the pointer halo element
const EVENT_EVERY_MS = 2600;
const PING_MS = 2600;
const LINK_MS = 3200;
const LINK_DELAY_MS = 700; // the answering ping lands once the line has drawn

const BARE_TAGS = new Set(["HTML", "BODY", "MAIN"]);

const CLEARANCE = 20; // px of empty canvas a ping needs on every side

function isBareAt(x: number, y: number): boolean {
  const el = document.elementFromPoint(x, y);
  if (!el) return false;
  return BARE_TAGS.has(el.tagName) || el.hasAttribute("data-signal-canvas");
}

/** True when the point and the space around it show bare canvas, so a ping never
 *  sits against text, a card, the navbar or a dialog backdrop. */
function isBareCanvas(x: number, y: number): boolean {
  return (
    isBareAt(x, y) &&
    isBareAt(x - CLEARANCE, y) &&
    isBareAt(x + CLEARANCE, y) &&
    isBareAt(x, y - CLEARANCE) &&
    isBareAt(x, y + CLEARANCE)
  );
}

function randomGridPoint(): { x: number; y: number } {
  const cols = Math.floor(window.innerWidth / GRID);
  const rows = Math.floor(window.innerHeight / GRID);
  return {
    x: (1 + Math.floor(Math.random() * Math.max(1, cols - 1))) * GRID,
    y: (4 + Math.floor(Math.random() * Math.max(1, rows - 4))) * GRID,
  };
}

function findBarePoint(attempts = 14): { x: number; y: number } | null {
  for (let i = 0; i < attempts; i++) {
    const p = randomGridPoint();
    if (isBareCanvas(p.x, p.y)) return p;
  }
  return null;
}

/** A second bare grid point 3-6 cells away from `from`, for a connection line. */
function findNeighbour(from: { x: number; y: number }, attempts = 10) {
  for (let i = 0; i < attempts; i++) {
    const angle = Math.random() * Math.PI * 2;
    const cells = 3 + Math.floor(Math.random() * 4);
    const p = {
      x: Math.round((from.x + Math.cos(angle) * cells * GRID) / GRID) * GRID,
      y: Math.round((from.y + Math.sin(angle) * cells * GRID) / GRID) * GRID,
    };
    if (p.x === from.x && p.y === from.y) continue;
    if (p.x <= 0 || p.y <= 0 || p.x >= window.innerWidth || p.y >= window.innerHeight) continue;
    if (isBareCanvas(p.x, p.y)) return p;
  }
  return null;
}

function spawn(layer: HTMLElement, el: HTMLElement, lifetimeMs: number) {
  layer.appendChild(el);
  window.setTimeout(() => el.remove(), lifetimeMs);
}

function makePing(x: number, y: number, delayMs = 0, durationMs = PING_MS): HTMLElement {
  const ping = document.createElement("span");
  ping.className = "signal-ping";
  ping.style.left = `${x}px`;
  ping.style.top = `${y}px`;
  ping.style.animationDelay = `${delayMs}ms`;
  ping.style.animationDuration = `${durationMs}ms`;
  const ring = document.createElement("span");
  ring.className = "signal-ping-ring";
  ring.style.animationDelay = `${delayMs}ms`;
  ping.appendChild(ring);
  return ping;
}

function makeLink(a: { x: number; y: number }, b: { x: number; y: number }): HTMLElement {
  const link = document.createElement("span");
  link.className = "signal-link";
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const angle = Math.atan2(b.y - a.y, b.x - a.x);
  link.style.left = `${a.x}px`;
  link.style.top = `${a.y}px`;
  link.style.width = `${length}px`;
  link.style.setProperty("--link-angle", `${angle}rad`);
  return link;
}

export function SignalField() {
  const pingLayerRef = useRef<HTMLDivElement>(null);
  const haloRef = useRef<HTMLDivElement>(null);

  // Pings and connections on bare canvas
  useEffect(() => {
    const layer = pingLayerRef.current;
    if (!layer) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (reducedMotion.matches) return;

    let count = 0;
    const tick = () => {
      if (document.hidden) return;
      count += 1;
      const a = findBarePoint();
      if (!a) return;
      // Every third event draws a connection: ping, line, answering ping
      const b = count % 3 === 0 ? findNeighbour(a) : null;
      if (b) {
        // Both ends and the line fade out together
        spawn(layer, makePing(a.x, a.y, 0, LINK_MS), LINK_MS);
        spawn(layer, makeLink(a, b), LINK_MS);
        spawn(layer, makePing(b.x, b.y, LINK_DELAY_MS, LINK_MS - LINK_DELAY_MS), LINK_MS);
      } else {
        spawn(layer, makePing(a.x, a.y), PING_MS);
      }
    };

    const first = window.setTimeout(tick, 900);
    const interval = window.setInterval(tick, EVENT_EVERY_MS);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(interval);
      layer.replaceChildren();
    };
  }, []);

  // Pointer halo: dots near the cursor warm up (fine pointers only)
  useEffect(() => {
    const halo = haloRef.current;
    if (!halo) return;
    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (!finePointer.matches || reducedMotion.matches) return;

    let placed = false;
    let targetX = 0;
    let targetY = 0;
    let x = 0;
    let y = 0;
    let frame = 0;

    const render = () => {
      // Ease toward the pointer so the halo trails a little
      x += (targetX - x) * 0.18;
      y += (targetY - y) * 0.18;
      const left = Math.round(x - HALO / 2);
      const top = Math.round(y - HALO / 2);
      halo.style.transform = `translate3d(${left}px, ${top}px, 0)`;
      // Counter-shift the pattern so the warm dots sit exactly on the grid
      halo.style.backgroundPosition = `${-left - 1}px ${-top - 1}px`;
      if (Math.abs(targetX - x) > 0.5 || Math.abs(targetY - y) > 0.5) {
        frame = requestAnimationFrame(render);
      } else {
        frame = 0;
      }
    };

    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse" && event.pointerType !== "pen") return;
      targetX = event.clientX;
      targetY = event.clientY;
      if (!placed) {
        // First move: appear at the pointer instead of sliding in from a corner
        placed = true;
        x = targetX;
        y = targetY;
      }
      halo.dataset.active = "true";
      if (!frame) frame = requestAnimationFrame(render);
    };
    const onLeave = () => {
      halo.dataset.active = "false";
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    return () => {
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="signal-field pointer-events-none fixed inset-0 z-0 overflow-hidden"
    >
      <div className="signal-glow absolute inset-0" />
      <div className="signal-dots absolute inset-0" />
      <div ref={haloRef} className="signal-halo absolute left-0 top-0" data-active="false" />
      <div ref={pingLayerRef} className="absolute inset-0" />
    </div>
  );
}
