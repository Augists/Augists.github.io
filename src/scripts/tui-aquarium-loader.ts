import "./tui-types";

interface AquariumEngineModule {
  createWorld: (w: number, h: number, seed?: number) => unknown;
  stepWorld: (world: unknown, rawDt: number) => void;
  renderWorld: (ctx: CanvasRenderingContext2D, world: unknown, sprites: unknown) => void;
  getSprites: () => unknown;
}

let initialized = false;

export function initTuiAquariumLoader(): void {
  if (initialized) return;

  const overlay = document.getElementById("tuiAquariumOverlay");
  const canvas = document.getElementById("tuiAquariumCanvas") as HTMLCanvasElement | null;
  const hint = document.getElementById("tuiAquariumHint");
  if (!overlay || !canvas) return;

  const BOT_RE =
    /(?:bot|crawl|spider|slurp|GPTBot|ChatGPT-User|OAI-SearchBot|ClaudeBot|Claude-User|anthropic-ai|PerplexityBot|CCBot|Google-Extended|Applebot|facebookexternalhit|Twitterbot|LinkedInBot|Slackbot|Discordbot|TelegramBot|WhatsApp|Pinterest|Ahrefs|Semrush|MJ12|DotBot|PetalBot|Bytespider|Amazonbot|DuckDuckBot|Baiduspider|Yandex)/i;
  if (BOT_RE.test(navigator.userAgent)) return;

  initialized = true;

  const IDLE_MS = Math.max(
    10_000,
    Number(overlay.getAttribute("data-idle-ms") || "60000"),
  );
  const REDUCED_MQ = window.matchMedia("(prefers-reduced-motion: reduce)");
  const isTui = () => document.documentElement.dataset.ui === "tui";

  let enginePromise: Promise<AquariumEngineModule> | null = null;
  let engine: AquariumEngineModule | null = null;

  const loadEngine = (): Promise<AquariumEngineModule> => {
    if (!enginePromise) {
      enginePromise = import("./tui-aquarium-engine.js").then((mod) => {
        engine = mod as AquariumEngineModule;
        return engine;
      });
    }
    return enginePromise;
  };

  let active = false;
  let idleTimer: number | null = null;
  let unmountTimer: number | null = null;
  let hintTimer: number | null = null;
  let rafId = 0;
  let lastFrame: number | null = null;
  let world: unknown = null;
  let openedAt = 0;
  let swallowClickUntil = 0;
  let moveAnchor: { x: number; y: number; at: number } | null = null;
  let lastPointer = { x: 0, y: 0 };

  const ctx = canvas.getContext("2d");

  const resizeCanvas = () => {
    if (!ctx || !engine) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const pixelScale = vw < 640 ? 3 : 4;
    const cw = Math.max(200, Math.ceil(vw / pixelScale));
    const ch = Math.max(140, Math.ceil(vh / pixelScale));
    canvas.width = cw;
    canvas.height = ch;
    world = engine.createWorld(cw, ch, 2026);
    engine.renderWorld(ctx, world, engine.getSprites());
  };

  const loop = (now: number) => {
    if (!active || !ctx || !world || !engine) return;
    if (lastFrame !== null) {
      engine.stepWorld(world, (now - lastFrame) / 1000);
      engine.renderWorld(ctx, world, engine.getSprites());
    }
    lastFrame = now;
    rafId = requestAnimationFrame(loop);
  };

  const stopLoop = () => {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
    lastFrame = null;
  };

  const clearIdleTimer = () => {
    if (idleTimer !== null) {
      window.clearTimeout(idleTimer);
      idleTimer = null;
    }
  };

  const scheduleIdle = () => {
    clearIdleTimer();
    if (active || !isTui() || document.hidden || REDUCED_MQ.matches) return;
    idleTimer = window.setTimeout(() => {
      idleTimer = null;
      if (!active && isTui() && !document.hidden && !REDUCED_MQ.matches) {
        void openAquarium();
      }
    }, IDLE_MS);
  };

  const openAquarium = async (force = false) => {
    if (!ctx) return;
    if (!force && (!isTui() || REDUCED_MQ.matches)) return;
    if (unmountTimer !== null) {
      window.clearTimeout(unmountTimer);
      unmountTimer = null;
    }
    if (active) return;

    clearIdleTimer();
    active = true;
    openedAt = performance.now();
    moveAnchor = null;

    await loadEngine();
    if (!active) return;

    overlay.classList.add("mounted");
    resizeCanvas();
    if (hint) {
      hint.classList.remove("faded");
      if (hintTimer !== null) window.clearTimeout(hintTimer);
      hintTimer = window.setTimeout(() => hint.classList.add("faded"), 4500);
    }

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (active) overlay.classList.add("visible");
      });
    });

    stopLoop();
    if (!document.hidden) rafId = requestAnimationFrame(loop);
  };

  const closeAquarium = () => {
    if (!active) return;
    active = false;
    overlay.classList.remove("visible");
    if (hintTimer !== null) {
      window.clearTimeout(hintTimer);
      hintTimer = null;
    }

    if (unmountTimer !== null) window.clearTimeout(unmountTimer);
    unmountTimer = window.setTimeout(() => {
      unmountTimer = null;
      if (!active) {
        stopLoop();
        overlay.classList.remove("mounted");
      }
    }, 280);

    scheduleIdle();
  };

  const shouldDismissOnMove = (x: number, y: number, ts: number) => {
    if (!moveAnchor || ts - moveAnchor.at > 1000) {
      moveAnchor = { x: lastPointer.x || x, y: lastPointer.y || y, at: ts };
    }
    lastPointer = { x, y };
    return Math.hypot(x - moveAnchor.x, y - moveAnchor.y) >= 18;
  };

  const onPointerMove = (e: PointerEvent) => {
    if (!active) {
      lastPointer = { x: e.clientX, y: e.clientY };
      scheduleIdle();
      return;
    }
    if (performance.now() - openedAt < 450) return;
    if (shouldDismissOnMove(e.clientX, e.clientY, e.timeStamp)) {
      closeAquarium();
    }
  };

  const onImmediateInput = (e: Event) => {
    if (!active) {
      scheduleIdle();
      return;
    }
    if (performance.now() - openedAt < 450) return;
    if (e.type === "keydown") {
      e.preventDefault();
      e.stopPropagation();
    } else if (e.type === "pointerdown" || e.type === "touchstart") {
      swallowClickUntil = performance.now() + 450;
    }
    closeAquarium();
  };

  const onCaptureClick = (e: MouseEvent) => {
    if (active || performance.now() < swallowClickUntil) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  const onVisibility = () => {
    if (document.hidden) {
      clearIdleTimer();
      stopLoop();
    } else if (active) {
      rafId = requestAnimationFrame(loop);
    } else {
      scheduleIdle();
    }
  };

  new MutationObserver(() => {
    if (!isTui()) {
      clearIdleTimer();
      if (active) closeAquarium();
    } else if (!active) {
      scheduleIdle();
    }
  }).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-ui"],
  });

  window.addEventListener("pointermove", onPointerMove, { passive: true });
  window.addEventListener("pointerdown", onImmediateInput, { passive: true });
  window.addEventListener("wheel", onImmediateInput, { passive: true });
  window.addEventListener("touchstart", onImmediateInput, { passive: true });
  window.addEventListener("click", onCaptureClick, true);
  window.addEventListener(
    "scroll",
    () => {
      if (!active) scheduleIdle();
    },
    { passive: true },
  );
  window.addEventListener("keydown", onImmediateInput, true);
  window.addEventListener("resize", () => {
    if (active) resizeCanvas();
  });
  document.addEventListener("visibilitychange", onVisibility);
  REDUCED_MQ.addEventListener("change", () => {
    if (REDUCED_MQ.matches && active) closeAquarium();
    else scheduleIdle();
  });

  window.addEventListener("augists:open-screensaver", () => {
    void openAquarium(true);
  });

  window.__augistsAquarium = {
    open: () => void openAquarium(true),
    close: closeAquarium,
    isActive: () => active,
    idleMs: IDLE_MS,
  };

  const params = new URLSearchParams(window.location.search);
  if (isTui() && (params.has("aquarium") || params.has("screensaver"))) {
    void openAquarium(true);
  } else {
    scheduleIdle();
  }
}
