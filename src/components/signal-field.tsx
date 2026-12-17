import { useEffect, useRef } from "react";

import { cn } from "@/lib/utils";

interface SignalFieldProps {
  className?: string;
  /** 1 is the landing-page density. Use less for small panels. */
  density?: number;
  /** Lets the pointer join in: it links to nearby agents like a user talking to them. */
  interactive?: boolean;
  /** For panels that stay dark in both themes: uses fixed bright colours. */
  onDark?: boolean;
}

interface Agent {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  tone: 0 | 1;
  born: number;
  pulse: number;
  phase: number;
}

interface Packet {
  from: number;
  to: number;
  t: number;
  speed: number;
}

const LINK_RANGE = 150;
const POINTER_RANGE = 190;

/**
 * A living picture of what Sedata.AI does: agents drift in dark water, find each other, and pass
 * messages along threads of light. Each message that lands makes its receiver ripple.
 *
 * Colours come from the theme tokens, so it follows light and dark. It pauses off-screen and in
 * hidden tabs, and with reduced motion it draws one still frame instead of animating.
 */
export function SignalField({
  className,
  density = 1,
  interactive = true,
  onDark = false,
}: SignalFieldProps) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const root = document.documentElement;

    let width = 0;
    let height = 0;
    let dark = root.classList.contains("dark");
    let tones = ["#0a5c6c", "#6f4fc2", "#d9701f"];
    const agents: Agent[] = [];
    const packets: Packet[] = [];
    const pointer = { x: 0, y: 0, active: false };
    let elapsed = 0;
    let spawnIn = 0.4;
    let last = 0;
    let raf = 0;
    let onScreen = true;

    const readPalette = () => {
      if (onDark) {
        dark = true;
        tones = ["#4fd6e8", "#8f7bf0", "#ff9d4d"];
        return;
      }
      const styles = getComputedStyle(root);
      const read = (name: string, fallback: string) =>
        styles.getPropertyValue(name).trim() || fallback;
      dark = root.classList.contains("dark");
      tones = [
        read("--primary", tones[0] ?? "#0a5c6c"),
        read("--node-tool", tones[1] ?? "#6f4fc2"),
        read("--coral", tones[2] ?? "#d9701f"),
      ];
    };

    const makeAgent = (born: number): Agent => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 22,
      vy: (Math.random() - 0.5) * 22,
      r: 1.5 + Math.random() * 1.9,
      tone: Math.random() < 0.72 ? 0 : 1,
      born,
      pulse: 0,
      phase: Math.random() * Math.PI * 2,
    });

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const wasEmpty = width === 0 || height === 0;
      width = rect.width;
      height = rect.height;
      if (wasEmpty) {
        // Agents made before the canvas had a size would all sit in the corner.
        for (const agent of agents) {
          agent.x = Math.random() * width;
          agent.y = Math.random() * height;
        }
      }
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(width * ratio));
      canvas.height = Math.max(1, Math.round(height * ratio));
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);

      const target = Math.round(
        Math.min(72, Math.max(12, ((width * height) / 15000) * density)),
      );
      while (agents.length < target) agents.push(makeAgent(elapsed + agents.length * 0.03));
      agents.length = Math.min(agents.length, target);
      packets.length = 0;
    };

    const step = (dt: number) => {
      for (const agent of agents) {
        if (pointer.active) {
          const dx = pointer.x - agent.x;
          const dy = pointer.y - agent.y;
          const dist = Math.hypot(dx, dy);
          if (dist < POINTER_RANGE && dist > 1) {
            agent.vx += (dx / dist) * 14 * dt;
            agent.vy += (dy / dist) * 14 * dt;
          }
        }
        const speed = Math.hypot(agent.vx, agent.vy);
        if (speed > 26) {
          agent.vx *= 26 / speed;
          agent.vy *= 26 / speed;
        }
        agent.x += agent.vx * dt;
        agent.y += agent.vy * dt;
        if (agent.x < -20) agent.x = width + 20;
        else if (agent.x > width + 20) agent.x = -20;
        if (agent.y < -20) agent.y = height + 20;
        else if (agent.y > height + 20) agent.y = -20;
        agent.pulse = Math.max(0, agent.pulse - dt * 1.3);
      }

      spawnIn -= dt;
      if (spawnIn <= 0 && elapsed > 1.2) {
        spawnIn = 0.22 + Math.random() * 0.4;
        const fromIndex = Math.floor(Math.random() * agents.length);
        const from = agents[fromIndex];
        if (from) {
          const near: number[] = [];
          agents.forEach((other, index) => {
            if (index !== fromIndex && Math.hypot(other.x - from.x, other.y - from.y) < LINK_RANGE) {
              near.push(index);
            }
          });
          const to = near[Math.floor(Math.random() * near.length)];
          if (to !== undefined && packets.length < 18) {
            packets.push({ from: fromIndex, to, t: 0, speed: 0.55 + Math.random() * 0.5 });
          }
        }
      }

      for (let i = packets.length - 1; i >= 0; i--) {
        const packet = packets[i];
        if (!packet) continue;
        packet.t += packet.speed * dt;
        if (packet.t >= 1) {
          const receiver = agents[packet.to];
          if (receiver) receiver.pulse = 1;
          packets.splice(i, 1);
        }
      }
    };

    const glow = (x: number, y: number, radius: number, color: string, alpha: number) => {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    };

    const draw = () => {
      ctx.clearRect(0, 0, width, height);
      ctx.globalCompositeOperation = dark ? "lighter" : "source-over";
      const intro = Math.min(1, elapsed / 1.8);
      const lineBoost = dark ? 0.55 : 0.5;

      // Threads between agents that have found each other.
      ctx.lineWidth = 0.9;
      for (let i = 0; i < agents.length; i++) {
        const a = agents[i];
        if (!a) continue;
        for (let j = i + 1; j < agents.length; j++) {
          const b = agents[j];
          if (!b) continue;
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          if (d > LINK_RANGE) continue;
          ctx.globalAlpha = Math.pow(1 - d / LINK_RANGE, 1.6) * lineBoost * intro;
          ctx.strokeStyle = tones[a.tone] ?? "#0a5c6c";
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }

      // The pointer speaks to its nearest agents.
      if (pointer.active) {
        const reach = agents
          .map((agent) => ({ agent, d: Math.hypot(agent.x - pointer.x, agent.y - pointer.y) }))
          .filter((item) => item.d < POINTER_RANGE)
          .sort((p, q) => p.d - q.d)
          .slice(0, 4);
        ctx.strokeStyle = tones[2] ?? "#d9701f";
        for (const { agent, d } of reach) {
          ctx.globalAlpha = (1 - d / POINTER_RANGE) * 0.75;
          ctx.beginPath();
          ctx.moveTo(pointer.x, pointer.y);
          ctx.lineTo(agent.x, agent.y);
          ctx.stroke();
        }
        glow(pointer.x, pointer.y, 14, tones[2] ?? "#d9701f", dark ? 0.1 : 0.12);
        glow(pointer.x, pointer.y, 3, tones[2] ?? "#d9701f", 0.9);
      }

      // The agents themselves.
      for (const agent of agents) {
        const age = Math.min(1, Math.max(0, (elapsed - agent.born) / 0.9));
        if (age <= 0) continue;
        const color = tones[agent.tone] ?? "#0a5c6c";
        const breathe = 1 + 0.18 * Math.sin(elapsed * 1.5 + agent.phase);
        const core = agent.r * breathe * (0.4 + 0.6 * age);
        glow(agent.x, agent.y, core * 6.5, color, (dark ? 0.045 : 0.05) * age);
        glow(agent.x, agent.y, core * 3.2, color, (dark ? 0.1 : 0.1) * age);
        glow(agent.x, agent.y, core, color, 0.95 * age);
        if (agent.pulse > 0) {
          ctx.globalAlpha = agent.pulse * 0.6;
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(agent.x, agent.y, core * 2 + (1 - agent.pulse) * 26, 0, Math.PI * 2);
          ctx.stroke();
          ctx.lineWidth = 0.9;
        }
      }

      // Messages in flight, in the warm "lure" colour so they read apart from the threads.
      const lure = tones[2] ?? "#d9701f";
      for (const packet of packets) {
        const a = agents[packet.from];
        const b = agents[packet.to];
        if (!a || !b) continue;
        for (let k = 3; k >= 0; k--) {
          const t = Math.max(0, packet.t - k * 0.035);
          const x = a.x + (b.x - a.x) * t;
          const y = a.y + (b.y - a.y) * t;
          if (k === 0) {
            glow(x, y, 9, lure, dark ? 0.2 : 0.22);
            glow(x, y, 2.6, lure, 1);
          } else {
            glow(x, y, 2 - k * 0.3, lure, 0.5 - k * 0.12);
          }
        }
      }

      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    };

    const frame = (now: number) => {
      const dt = Math.min((now - last) / 1000 || 0.016, 0.05);
      last = now;
      elapsed += dt;
      step(dt);
      draw();
      raf = onScreen && !document.hidden ? requestAnimationFrame(frame) : 0;
    };

    const start = () => {
      if (raf || reduceMotion) return;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };

    const stop = () => {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    };

    const still = () => {
      // One calm frame: let the field settle, then draw it once.
      elapsed = 6;
      for (let i = 0; i < 90; i++) step(1 / 30);
      for (const agent of agents) agent.born = 0;
      draw();
    };

    readPalette();
    resize();
    if (reduceMotion) still();
    else start();

    const resizeObserver = new ResizeObserver(() => {
      resize();
      if (reduceMotion) still();
    });
    resizeObserver.observe(canvas);

    const visibility = new IntersectionObserver((entries) => {
      onScreen = entries.some((entry) => entry.isIntersecting);
      if (onScreen) start();
      else stop();
    });
    visibility.observe(canvas);

    const onVisibilityChange = () => {
      if (document.hidden) stop();
      else if (onScreen) start();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    // Follow the light/dark switch.
    const themeObserver = new MutationObserver(() => {
      readPalette();
      if (reduceMotion) draw();
    });
    themeObserver.observe(root, { attributes: true, attributeFilter: ["class"] });

    const onPointerMove = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      pointer.active = x >= 0 && y >= 0 && x <= rect.width && y <= rect.height;
      pointer.x = x;
      pointer.y = y;
    };
    const onPointerOut = () => {
      pointer.active = false;
    };
    if (interactive && !reduceMotion) {
      window.addEventListener("pointermove", onPointerMove, { passive: true });
      document.addEventListener("pointerleave", onPointerOut);
    }

    return () => {
      stop();
      resizeObserver.disconnect();
      visibility.disconnect();
      themeObserver.disconnect();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerleave", onPointerOut);
    };
  }, [density, interactive, onDark]);

  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      className={cn("pointer-events-none absolute inset-0 size-full", className)}
    />
  );
}
