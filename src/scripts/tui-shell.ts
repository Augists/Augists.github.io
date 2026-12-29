import {
  ensureMapleFonts,
  escapeHtml,
  fetchAllPosts,
  postHref,
  type ClientPost,
} from "./dom";
import { initTuiAquariumLoader } from "./tui-aquarium-loader";
import "./tui-types";

let shellInitialized = false;

export function initTuiShell(): void {
  if (shellInitialized) return;

  const dock = document.querySelector<HTMLElement>(".nvim-dock");
  if (!dock) return;
  shellInitialized = true;

  ensureMapleFonts();
  initTuiAquariumLoader();

  const SCHEMES = [
    "tokyonight",
    "gruvbox",
    "catppuccin",
    "nord",
    "phosphor",
    "alabaster",
  ];
  const NAV_WINDOWS = [
    { key: "dashboard", label: "0::home", href: "/" },
    { key: "archive", label: "2::archive", href: "/archive/1/" },
    { key: "tags", label: "3::tags", href: "/tags/" },
    { key: "gallery", label: "4::gallery", href: "/gallery/" },
    { key: "links", label: "5::links", href: "/links/" },
    { key: "about", label: "6::about", href: "/about/" },
    { key: "subscribe", label: "7::sub", href: "/subscribe/" },
  ];
  const COMMANDS = [
    { cmd: "colo tokyonight", desc: "Tokyo Night (暗)" },
    { cmd: "colo gruvbox", desc: "Gruvbox Dark (暗)" },
    { cmd: "colo catppuccin", desc: "Catppuccin Mocha (暗)" },
    { cmd: "colo nord", desc: "Nord Frost (暗)" },
    { cmd: "colo phosphor", desc: "CRT Phosphor (暗)" },
    { cmd: "colo alabaster", desc: "Alabaster Paper (浅)" },
    { cmd: "find", desc: "打开 Ctrl+K 全局跳转" },
    { cmd: "liga", desc: "开关 Maple Mono 连字" },
    { cmd: "font", desc: "切换文章正文字体" },
    { cmd: "classic", desc: "切换到旧版 Editorial 前端" },
    { cmd: "tui", desc: "切换到新版 Terminal 前端" },
    { cmd: "roll", desc: "重新按设备概率随机抽签前端" },
    { cmd: "dive", desc: "进入像素深海屏保动画 (闲置 60s 自动触发)" },
    { cmd: "aquarium", desc: "进入像素深海屏保动画" },
    { cmd: "home", desc: "前往 0::home" },
    { cmd: "archive", desc: "前往 2::archive" },
    { cmd: "tags", desc: "前往 3::tags" },
    { cmd: "gallery", desc: "前往 4::gallery" },
    { cmd: "links", desc: "前往 5::links" },
    { cmd: "about", desc: "前往 6::about" },
    { cmd: "sub", desc: "前往 7::sub" },
    { cmd: "toc", desc: "文章页开关目录" },
    { cmd: "comments", desc: "文章页跳到 Giscus 评论区" },
    { cmd: "noh", desc: "清空首页搜索过滤" },
    { cmd: "q", desc: "关闭弹窗 / 返回上一页" },
    { cmd: "help", desc: "打开帮助面板" },
  ];

  const activeWin = dock.getAttribute("data-active-win") || "dashboard";
  const desktopProb = Number(dock.getAttribute("data-desktop-prob") || "0.9");
  const mobileProb = Number(dock.getAttribute("data-mobile-prob") || "0.1");

  const $ = <T extends HTMLElement = HTMLElement>(id: string) =>
    document.getElementById(id) as T | null;
  const isTui = () => document.documentElement.dataset.ui === "tui";

  let mode = "NORMAL";
  let wildIdx = 0;
  const cmdHistory: string[] = [];
  let cmdHistPos = -1;
  let pendingKey: string | null = null;
  let pendingTimer: number | undefined;
  let postsCache: ClientPost[] | null = null;
  let paletteIdx = 0;
  let listCursor = -1;
  let lastFocusedEl: HTMLElement | null = null;

  const setEcho = (msg: string, cls = "") => {
    const el = $("tuiCmdEcho");
    if (!el) return;
    el.textContent = msg;
    el.className = "cmd-echo" + (cls ? " " + cls : "");
  };

  const setMode = (m: string) => {
    mode = m;
    const pill = $("tuiModePill");
    const sep = $("tuiPlModeSep");
    if (!pill || !sep) return;
    pill.innerHTML = `<span class="nf">&#xe6ae;</span>${escapeHtml(m)}`;
    const mod = m === "COMMAND" ? " cmd" : m === "SEARCH" ? " search" : "";
    pill.className = "mode-pill" + mod;
    sep.className = "pl-sep pl-mode-to-git" + mod;
  };

  const syncDarkClassForTui = (scheme: string) => {
    const isLight = scheme === "alabaster";
    document.documentElement.classList.toggle("dark", !isLight);
    document.documentElement.classList.toggle("light", isLight);
  };

  const syncDarkClassForClassic = () => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem("theme");
    } catch {}
    const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const t =
      saved === "dark" || saved === "light"
        ? saved
        : prefersDark
          ? "dark"
          : "light";
    document.documentElement.classList.toggle("dark", t === "dark");
    document.documentElement.classList.toggle("light", t === "light");
  };

  const setScheme = (name: string, silent = false) => {
    if (!SCHEMES.includes(name)) {
      setEcho(`[ERROR] E185: Cannot find color scheme '${name}'`, "err");
      return;
    }
    document.documentElement.dataset.scheme = name;
    try {
      localStorage.setItem("augists_tui_scheme", name);
    } catch {}
    if (isTui()) syncDarkClassForTui(name);
    const btn = $("tuiSchemeBtn");
    if (btn) btn.innerHTML = `<span class="nf">&#xf03d8;</span>${escapeHtml(name)}`;
    const sysVal = $("tuiSysThemeVal");
    if (sysVal) sysVal.textContent = name;
    if (!silent) setEcho(`colorscheme ==> ${name}`, "ok");
  };

  const cycleScheme = () => {
    const cur = document.documentElement.dataset.scheme || "tokyonight";
    const next = SCHEMES[(SCHEMES.indexOf(cur) + 1) % SCHEMES.length];
    setScheme(next);
  };

  const applyLigaUI = (silent = false) => {
    const on = document.documentElement.dataset.liga !== "off";
    const label = on ? "ON" : "OFF";
    const topBtn = $("tuiTopLigaBtn");
    if (topBtn) {
      topBtn.textContent = `calt::${label}`;
      topBtn.classList.toggle("on", on);
    }
    const stBtn = $("tuiStatusLigaBtn");
    if (stBtn) stBtn.textContent = `calt:${label}`;
    const paneBtn = $("tuiPaneLigaBtn");
    if (paneBtn) {
      paneBtn.textContent = `[L: ${label}]`;
      paneBtn.classList.toggle("off", !on);
    }
    if (!silent)
      setEcho(`Maple ligatures (calt + ss03) ==> ${label}`, on ? "ok" : "");
  };

  const toggleLiga = () => {
    const next = document.documentElement.dataset.liga === "off" ? "on" : "off";
    document.documentElement.dataset.liga = next;
    try {
      localStorage.setItem("augists_tui_liga", next);
    } catch {}
    applyLigaUI();
  };

  const applyProseUI = (silent = false) => {
    const cur =
      document.documentElement.dataset.prose === "sans" ? "sans" : "maple";
    const btn = $("tuiTopProseBtn");
    if (btn) btn.textContent = `font::${cur}`;
    if (!silent)
      setEcho(
        `article prose font ==> ${cur === "maple" ? "Maple Mono NF CN" : "Sans-Serif"}`,
        "ok",
      );
  };

  const toggleProse = () => {
    const next =
      document.documentElement.dataset.prose === "sans" ? "maple" : "sans";
    document.documentElement.dataset.prose = next;
    try {
      localStorage.setItem("augists_tui_prose", next);
    } catch {}
    applyProseUI();
  };

  const toggleToc = () => {
    if (activeWin !== "article") {
      setEcho("[INFO] No TOC sidebar on this page");
      return;
    }
    const next =
      document.documentElement.dataset.tocHidden === "true" ? "false" : "true";
    document.documentElement.dataset.tocHidden = next;
    try {
      localStorage.setItem("augists_tui_toc_hidden", next);
    } catch {}
    setEcho(
      `outline sidebar ==> ${next === "true" ? "HIDDEN (full width)" : "VISIBLE"}`,
      "ok",
    );
  };

  const yankUrl = () => {
    const url = location.href;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(url).then(
        () => setEcho(`Yanked URL ==> ${url}`, "ok"),
        () => setEcho("[WARN] Clipboard unavailable", "err"),
      );
    } else {
      setEcho(`[INFO] ${url}`);
    }
  };

  const smartBack = () => {
    if (activeWin === "article") {
      if (
        document.referrer &&
        document.referrer.startsWith(location.origin) &&
        document.referrer !== location.href
      ) {
        history.back();
      } else {
        location.href = "/archive/1/";
      }
    } else if (
      activeWin === "tags" &&
      !document.getElementById("tuiTagsSplit")
    ) {
      location.href = "/tags/";
    } else if (
      activeWin === "archive" &&
      /^\/archive\/\d{4}\//.test(location.pathname)
    ) {
      location.href = "/archive/1/";
    } else if (activeWin !== "dashboard") {
      location.href = "/";
    }
  };

  if (activeWin === "article") {
    try {
      sessionStorage.setItem("augists_last_post", location.pathname);
    } catch {}
    try {
      if (localStorage.getItem("augists_tui_toc_hidden") === "true") {
        document.documentElement.dataset.tocHidden = "true";
      }
    } catch {}
  }

  const switchFrontend = (
    target: "tui" | "classic",
    reason = "",
    pin = true,
  ) => {
    document.documentElement.dataset.ui = target;
    try {
      sessionStorage.setItem("augists_ui", target);
      if (pin) sessionStorage.setItem("augists_ui_pinned", "1");
      else sessionStorage.removeItem("augists_ui_pinned");
    } catch {}
    if (target === "tui") {
      ensureMapleFonts();
      syncDarkClassForTui(
        document.documentElement.dataset.scheme || "tokyonight",
      );
      setEcho(reason || "Switched ==> Terminal UI", "ok");
      window.dispatchEvent(new CustomEvent("augists:ui-changed", { detail: "tui" }));
    } else {
      syncDarkClassForClassic();
      window.dispatchEvent(new CustomEvent("augists:ui-changed", { detail: "classic" }));
    }
  };

  const rollFrontend = () => {
    const navData = (navigator as Navigator & { userAgentData?: { mobile?: boolean } })
      .userAgentData;
    const isMobile =
      Boolean(navData?.mobile) ||
      /Mobi|Android|iPhone|iPod/i.test(navigator.userAgent) ||
      window.matchMedia("(max-width: 768px)").matches;
    const p = isMobile ? mobileProb : desktopProb;
    let r: number;
    if (window.crypto && window.crypto.getRandomValues) {
      const buf = new Uint32Array(1);
      window.crypto.getRandomValues(buf);
      r = buf[0] / 4294967296;
    } else {
      r = Math.random();
    }
    const target: "tui" | "classic" = r < p ? "tui" : "classic";
    switchFrontend(target, `Rolled (${r.toFixed(2)} < ${p}) ==> ${target}`, false);
  };

  const openHelp = () => {
    const modal = $("tuiHelpModal");
    if (!modal) return;
    lastFocusedEl = document.activeElement as HTMLElement | null;
    modal.classList.add("open");
    modal.setAttribute("aria-hidden", "false");
    $("tuiCloseHelpBtn")?.focus();
  };

  const closeHelp = () => {
    const modal = $("tuiHelpModal");
    if (!modal) return;
    modal.classList.remove("open");
    modal.setAttribute("aria-hidden", "true");
    lastFocusedEl?.focus?.();
    lastFocusedEl = null;
  };

  /* ── Quick Jump Palette (Ctrl+K) ── */
  const getPaletteItems = () => {
    const q = ($<HTMLInputElement>("tuiPaletteInput")?.value || "")
      .trim()
      .toLowerCase();
    const winItems = NAV_WINDOWS.map((w) => ({
      kind: "[WIN]",
      cls: "info",
      label: w.label,
      sub: "切换窗口",
      href: w.href,
    }));
    const postItems = (postsCache || []).map((p) => ({
      kind: p.tags?.[0] ? `[${p.tags[0]}]` : "[POST]",
      cls: p.tags?.[0] === "ERROR" ? "err" : "note",
      label: p.title,
      sub: `${String(p.date || "").slice(0, 10)} · ${(p.tags || []).slice(0, 2).join(", ")}`,
      href: postHref(p.slug),
    }));
    const all = [...winItems, ...postItems];
    if (!q) return all.slice(0, 30);
    return all
      .filter(
        (it) =>
          it.label.toLowerCase().includes(q) ||
          it.sub.toLowerCase().includes(q) ||
          it.kind.toLowerCase().includes(q),
      )
      .slice(0, 40);
  };

  const renderPalette = () => {
    const box = $("tuiPaletteList");
    if (!box) return;
    const items = getPaletteItems();
    if (paletteIdx >= items.length) paletteIdx = Math.max(0, items.length - 1);
    if (!items.length) {
      box.innerHTML = `<div class="tui-empty" style="padding:16px">[WARN] 0 matches</div>`;
      return;
    }
    box.innerHTML = items
      .map(
        (it, i) => `
        <a class="tui-palette-item ${i === paletteIdx ? "cursor" : ""}" href="${escapeHtml(it.href)}" data-pi="${i}">
          <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
            <span class="mtag ${escapeHtml(it.cls)}" style="margin-right:8px">${escapeHtml(it.kind)}</span>${escapeHtml(it.label)}
          </span>
          <span style="color:var(--tui-muted);font-size:11.5px;white-space:nowrap">${escapeHtml(it.sub)}</span>
        </a>`,
      )
      .join("");
  };

  const openPalette = async () => {
    const modal = $("tuiPaletteModal");
    if (!modal) return;
    lastFocusedEl = document.activeElement as HTMLElement | null;
    modal.classList.add("open");
    modal.setAttribute("aria-hidden", "false");
    setMode("SEARCH");
    paletteIdx = 0;
    const inp = $<HTMLInputElement>("tuiPaletteInput");
    if (inp) {
      inp.value = "";
      window.setTimeout(() => inp.focus(), 10);
    }
    renderPalette();
    postsCache = await fetchAllPosts();
    renderPalette();
  };

  const closePalette = () => {
    const modal = $("tuiPaletteModal");
    modal?.classList.remove("open");
    modal?.setAttribute("aria-hidden", "true");
    $<HTMLInputElement>("tuiPaletteInput")?.blur();
    setMode("NORMAL");
    lastFocusedEl?.focus?.();
    lastFocusedEl = null;
  };

  window.__augistsTui = {
    setEcho,
    setMode,
    setScheme,
    cycleScheme,
    toggleLiga,
    toggleProse,
    switchFrontend,
    rollFrontend,
    openPalette,
    updateStatusPos: (txt) => {
      const el = $("tuiStatusPos");
      if (el) el.textContent = txt;
    },
    updateStatusBuf: (txt) => {
      const el = $("tuiStatusBuf");
      if (el) el.textContent = txt;
    },
  };

  /* ── Wildmenu & Ex Commands ── */
  const renderWildmenu = () => {
    const raw = ($<HTMLInputElement>("tuiCmdInput")?.value || "")
      .trim()
      .toLowerCase();
    const matches = COMMANDS.filter(
      (c) => !raw || c.cmd.includes(raw) || c.desc.toLowerCase().includes(raw),
    );
    const wm = $("tuiWildmenu");
    if (!wm) return;
    if (mode !== "COMMAND" || !matches.length) {
      wm.classList.remove("open");
      return;
    }
    if (wildIdx >= matches.length) wildIdx = 0;
    wm.innerHTML = matches
      .map(
        (m, i) =>
          `<button type="button" class="tui-wild-item ${i === wildIdx ? "active" : ""}" data-cmd="${escapeHtml(m.cmd)}">:${escapeHtml(m.cmd)}</button>`,
      )
      .join("");
    wm.classList.add("open");
    wm.querySelectorAll<HTMLButtonElement>(".tui-wild-item").forEach((btn) => {
      btn.addEventListener("mousedown", (e) => {
        e.preventDefault();
        execCommand(btn.getAttribute("data-cmd") || "");
        closeCmdMode();
      });
    });
  };

  const closeCmdMode = () => {
    const inp = $<HTMLInputElement>("tuiCmdInput");
    if (inp) {
      inp.value = "";
      inp.blur();
    }
    $("tuiWildmenu")?.classList.remove("open");
    setMode("NORMAL");
  };

  const execCommand = (raw: string) => {
    const clean = raw.trim().replace(/^[:：]/, "");
    if (!clean) return;
    cmdHistory.unshift(clean);
    cmdHistPos = -1;
    const [cmdRaw, argRaw] = clean.split(/\s+/);
    const cmd = (cmdRaw || "").toLowerCase();
    const arg = (argRaw || "").toLowerCase();

    if (cmd === "colo" || cmd === "colorscheme") {
      if (arg) setScheme(arg);
      else cycleScheme();
    } else if (cmd === "liga" || cmd === "calt") toggleLiga();
    else if (cmd === "font") toggleProse();
    else if (cmd === "find" || cmd === "telescope") void openPalette();
    else if (cmd === "classic") switchFrontend("classic");
    else if (cmd === "tui") switchFrontend("tui");
    else if (cmd === "roll") rollFrontend();
    else if (cmd === "dive" || cmd === "aquarium" || cmd === "screensaver") {
      setEcho("diving into deep sea...", "ok");
      window.dispatchEvent(new CustomEvent("augists:open-screensaver"));
    } else if (cmd === "home" || cmd === "dashboard") location.href = "/";
    else if (cmd === "archive") location.href = "/archive/1/";
    else if (cmd === "tags") location.href = "/tags/";
    else if (cmd === "gallery") location.href = "/gallery/";
    else if (cmd === "links") location.href = "/links/";
    else if (cmd === "about") location.href = "/about/";
    else if (cmd === "sub" || cmd === "subscribe" || cmd === "rss")
      location.href = "/subscribe/";
    else if (cmd === "toc" || cmd === "outline") toggleToc();
    else if (cmd === "comments") {
      const g = document.querySelector("[data-giscus-host]");
      if (g) g.scrollIntoView({ behavior: "smooth" });
      else setEcho("[INFO] No comments section on this page");
    } else if (cmd === "noh" || cmd === "nohlsearch") {
      window.dispatchEvent(new CustomEvent("tui:noh"));
      setEcho("[INFO] Cleared filters", "ok");
    } else if (cmd === "q" || cmd === "quit" || cmd === "unzoom") {
      if ($("tuiHelpModal")?.classList.contains("open")) closeHelp();
      else if (activeWin !== "dashboard") smartBack();
      else setEcho("[INFO] Already on 0::home");
    } else if (cmd === "help" || cmd === "h") {
      openHelp();
    } else {
      setEcho(`[ERROR] E492: Not an editor command: :${clean}`, "err");
    }
  };

  /* ── Shared Page Keyboard Cursor (Archive / Gallery / Links) ── */
  const getNavigableItems = (): HTMLElement[] => {
    if (activeWin === "gallery") {
      return Array.from(
        document.querySelectorAll<HTMLElement>("[data-photo-card]"),
      ).filter((el) => el.style.display !== "none" && !el.hasAttribute("data-broken"));
    }
    if (activeWin === "links") {
      return Array.from(document.querySelectorAll<HTMLElement>("main a.cover-card"));
    }
    if (
      activeWin === "archive" ||
      (activeWin === "tags" && !document.getElementById("tuiTagsSplit"))
    ) {
      return Array.from(document.querySelectorAll<HTMLElement>("main ul li a"));
    }
    return [];
  };

  const moveListCursor = (delta: number, absoluteIdx: number | null = null) => {
    const items = getNavigableItems();
    if (!items.length) return false;
    items.forEach((el) => el.classList.remove("tui-kbd-cursor"));
    if (absoluteIdx !== null) {
      listCursor = Math.max(0, Math.min(items.length - 1, absoluteIdx));
    } else {
      listCursor =
        listCursor < 0
          ? 0
          : Math.max(0, Math.min(items.length - 1, listCursor + delta));
    }
    const target = items[listCursor];
    target.classList.add("tui-kbd-cursor");
    target.scrollIntoView({ block: "nearest", behavior: "smooth" });
    const pos = $("tuiStatusPos");
    if (pos) pos.textContent = `${listCursor + 1}/${items.length}`;
    return true;
  };

  const activateListCursor = () => {
    const items = getNavigableItems();
    if (listCursor < 0 || !items[listCursor]) return false;
    const el = items[listCursor];
    if (activeWin === "gallery") {
      el.querySelector<HTMLElement>("[data-lightbox-trigger]")?.click();
    } else {
      el.click();
    }
    return true;
  };

  const jumpArticleHeading = (dir: number) => {
    const hs = Array.from(
      document.querySelectorAll<HTMLElement>(
        "[data-article-prose] h2[id], [data-article-prose] h3[id]",
      ),
    );
    if (!hs.length) return;
    let cur = 0;
    hs.forEach((h, i) => {
      if (h.getBoundingClientRect().top <= 140) cur = i;
    });
    const next = Math.max(0, Math.min(hs.length - 1, cur + dir));
    hs[next].scrollIntoView({ behavior: "smooth", block: "start" });
    setEcho(`heading ==> ${hs[next].textContent || ""}`, "ok");
  };

  /* ── Event Bindings ── */
  $("tuiPaletteBtn")?.addEventListener("click", () => void openPalette());
  $("tuiPaletteCloseBtn")?.addEventListener("click", closePalette);
  $("tuiPaletteModal")?.addEventListener("click", (e) => {
    if (e.target === $("tuiPaletteModal")) closePalette();
  });
  $("tuiTopLigaBtn")?.addEventListener("click", toggleLiga);
  $("tuiStatusLigaBtn")?.addEventListener("click", toggleLiga);
  $("tuiTopProseBtn")?.addEventListener("click", toggleProse);
  $("tuiSchemeBtn")?.addEventListener("click", cycleScheme);
  $("tuiSwitchClassicBtn")?.addEventListener("click", () =>
    switchFrontend("classic"),
  );
  $("tuiHelpTopBtn")?.addEventListener("click", openHelp);
  $("tuiCloseHelpBtn")?.addEventListener("click", closeHelp);
  $("tuiHelpModal")?.addEventListener("click", (e) => {
    if (e.target === $("tuiHelpModal")) closeHelp();
  });
  $("tuiBackTopBtn")?.addEventListener("click", () =>
    window.scrollTo({ top: 0, behavior: "smooth" }),
  );

  document.querySelectorAll<HTMLElement>("[data-tui-act]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const act = btn.getAttribute("data-tui-act");
      if (act === "toc") toggleToc();
      else if (act === "comments") execCommand("comments");
      else if (act === "yank") yankUrl();
      else if (act === "back") smartBack();
    });
  });

  document.querySelector("[data-gallery-filters]")?.addEventListener("click", () => {
    document
      .querySelectorAll(".tui-kbd-cursor")
      .forEach((el) => el.classList.remove("tui-kbd-cursor"));
    listCursor = -1;
  });

  $<HTMLInputElement>("tuiPaletteInput")?.addEventListener("input", () => {
    paletteIdx = 0;
    renderPalette();
  });
  $<HTMLInputElement>("tuiPaletteInput")?.addEventListener("keydown", (e) => {
    const items = getPaletteItems();
    if (e.key === "Escape") {
      e.preventDefault();
      closePalette();
    } else if (e.key === "ArrowDown" || (e.ctrlKey && e.key === "n")) {
      e.preventDefault();
      if (items.length) paletteIdx = (paletteIdx + 1) % items.length;
      renderPalette();
      document
        .querySelector(".tui-palette-item.cursor")
        ?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "ArrowUp" || (e.ctrlKey && e.key === "p")) {
      e.preventDefault();
      if (items.length)
        paletteIdx = (paletteIdx - 1 + items.length) % items.length;
      renderPalette();
      document
        .querySelector(".tui-palette-item.cursor")
        ?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = items[paletteIdx];
      closePalette();
      if (target) location.href = target.href;
    }
  });

  const cmdInput = $<HTMLInputElement>("tuiCmdInput");
  cmdInput?.addEventListener("focus", () => {
    setMode("COMMAND");
    wildIdx = 0;
    renderWildmenu();
  });
  cmdInput?.addEventListener("blur", () => {
    window.setTimeout(() => {
      if (document.activeElement !== cmdInput) {
        $("tuiWildmenu")?.classList.remove("open");
        if (mode === "COMMAND") setMode("NORMAL");
      }
    }, 120);
  });
  cmdInput?.addEventListener("input", () => {
    wildIdx = 0;
    renderWildmenu();
  });
  cmdInput?.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      closeCmdMode();
    } else if (e.key === "Tab") {
      e.preventDefault();
      const items =
        $("tuiWildmenu")?.querySelectorAll<HTMLElement>(".tui-wild-item") || [];
      if (items.length) {
        if (e.shiftKey) wildIdx = (wildIdx - 1 + items.length) % items.length;
        cmdInput.value = items[wildIdx % items.length].getAttribute("data-cmd") || "";
        if (!e.shiftKey) wildIdx = (wildIdx + 1) % items.length;
        renderWildmenu();
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (cmdHistory.length) {
        cmdHistPos = Math.min(cmdHistory.length - 1, cmdHistPos + 1);
        cmdInput.value = cmdHistory[cmdHistPos];
        renderWildmenu();
      }
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      if (cmdHistPos > 0) {
        cmdHistPos--;
        cmdInput.value = cmdHistory[cmdHistPos];
      } else {
        cmdHistPos = -1;
        cmdInput.value = "";
      }
      renderWildmenu();
    } else if (e.key === "Enter") {
      e.preventDefault();
      execCommand(cmdInput.value);
      closeCmdMode();
    }
  });

  /* Custom Right-Click TUI Context Menu */
  const hideCtx = () => $("tuiCtxMenu")?.classList.remove("open");
  document.addEventListener("contextmenu", (e) => {
    if (!isTui()) return;
    const t = e.target as HTMLElement | null;
    const sel = window.getSelection()?.toString();
    if (
      sel ||
      !t ||
      t.tagName === "INPUT" ||
      t.tagName === "TEXTAREA" ||
      t.tagName === "A" ||
      t.tagName === "IMG" ||
      t.closest?.("a, pre")
    ) {
      return;
    }
    e.preventDefault();
    const menu = $("tuiCtxMenu");
    if (!menu) return;
    menu.classList.add("open");
    const mw = menu.offsetWidth || 230;
    const mh = menu.offsetHeight || 250;
    menu.style.left = Math.max(8, Math.min(e.clientX, window.innerWidth - mw - 10)) + "px";
    menu.style.top = Math.max(8, Math.min(e.clientY, window.innerHeight - mh - 62)) + "px";
  });
  document.addEventListener("click", hideCtx);
  $("tuiCtxMenu")
    ?.querySelectorAll<HTMLElement>("[data-ctx]")
    .forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        hideCtx();
        const act = btn.getAttribute("data-ctx");
        if (act === "palette") void openPalette();
        else if (act === "home") location.href = "/";
        else if (act === "top") window.scrollTo({ top: 0, behavior: "smooth" });
        else if (act === "scheme") cycleScheme();
        else if (act === "liga") toggleLiga();
        else if (act === "font") toggleProse();
        else if (act === "dive")
          window.dispatchEvent(new CustomEvent("augists:open-screensaver"));
        else if (act === "classic") switchFrontend("classic");
        else if (act === "help") openHelp();
      });
    });

  /* Gallery lightbox wheel support */
  const galleryLightbox = document.querySelector<HTMLElement>("[data-lightbox]");
  if (galleryLightbox) {
    galleryLightbox.addEventListener(
      "wheel",
      (e) => {
        if (!isTui() || galleryLightbox.classList.contains("hidden")) return;
        e.preventDefault();
        const btn =
          e.deltaY > 0
            ? document.querySelector<HTMLElement>("[data-lightbox-next]")
            : document.querySelector<HTMLElement>("[data-lightbox-prev]");
        btn?.click();
      },
      { passive: false },
    );
  }

  /* Scroll percentage & Back-to-top */
  const updateScrollStatus = () => {
    if (!isTui()) return;
    $("tuiBackTopBtn")?.classList.toggle("hidden", window.scrollY < 260);
    const docH = Math.max(
      1,
      document.documentElement.scrollHeight - window.innerHeight,
    );
    const pct = Math.min(100, Math.round((window.scrollY / docH) * 100));
    if (activeWin !== "dashboard" || listCursor < 0) {
      const pos = $("tuiStatusPos");
      if (pos) pos.textContent = pct === 0 ? "TOP" : pct >= 99 ? "BOT" : `${pct}%`;
    }
  };
  window.addEventListener("scroll", updateScrollStatus, { passive: true });

  /* ── Global Keyboard Engine (Vim + Tmux + Chinese IME Fallback) ── */
  const setPending = (k: string) => {
    pendingKey = k;
    window.clearTimeout(pendingTimer);
    pendingTimer = window.setTimeout(() => {
      pendingKey = null;
    }, 550);
  };

  document.addEventListener("keydown", (e) => {
    if (e.defaultPrevented || !isTui()) return;
    hideCtx();

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      if ($("tuiPaletteModal")?.classList.contains("open")) closePalette();
      else void openPalette();
      return;
    }

    if (e.altKey && e.key >= "0" && e.key <= "7") {
      e.preventDefault();
      let lastPost = "/archive/1/";
      try {
        lastPost = sessionStorage.getItem("augists_last_post") || "/archive/1/";
      } catch {}
      const map: Record<string, string> = {
        "0": "/",
        "1": lastPost,
        "2": "/archive/1/",
        "3": "/tags/",
        "4": "/gallery/",
        "5": "/links/",
        "6": "/about/",
        "7": "/subscribe/",
      };
      if (map[e.key]) location.href = map[e.key];
      return;
    }

    const ae = document.activeElement as HTMLElement | null;
    if (ae && (ae.tagName === "INPUT" || ae.tagName === "TEXTAREA")) {
      if (e.key === "Escape") {
        ae.blur();
        setMode("NORMAL");
      }
      return;
    }

    if (
      e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      (e.key === "d" || e.key === "u")
    ) {
      e.preventDefault();
      window.scrollBy({
        top: window.innerHeight * (e.key === "d" ? 0.55 : -0.55),
        behavior: "smooth",
      });
      return;
    }

    if (e.ctrlKey || e.metaKey || e.altKey) return;

    const proseLightbox = document.querySelector<HTMLElement>(
      "[data-prose-lightbox]",
    );
    if (proseLightbox && !proseLightbox.classList.contains("hidden")) {
      if (e.key === "Escape" || e.key === "q" || e.key === "Enter") {
        e.preventDefault();
        proseLightbox.click();
      }
      return;
    }

    if (galleryLightbox && !galleryLightbox.classList.contains("hidden")) {
      if (e.key === "l" || e.key === "j") {
        e.preventDefault();
        document.querySelector<HTMLElement>("[data-lightbox-next]")?.click();
      } else if (e.key === "h" || e.key === "k") {
        e.preventDefault();
        document.querySelector<HTMLElement>("[data-lightbox-prev]")?.click();
      } else if (e.key === "q") {
        e.preventDefault();
        document.querySelector<HTMLElement>("[data-lightbox-close]")?.click();
      }
      return;
    }

    if ($("tuiHelpModal")?.classList.contains("open")) {
      if (
        e.key === "Escape" ||
        e.key === "q" ||
        e.key === "?" ||
        e.key === "？"
      ) {
        e.preventDefault();
        closeHelp();
      }
      return;
    }
    if ($("tuiPaletteModal")?.classList.contains("open")) return;

    if (
      e.key === ":" ||
      e.key === "：" ||
      (e.code === "Semicolon" && e.shiftKey)
    ) {
      e.preventDefault();
      cmdInput?.focus();
      return;
    }
    if (
      e.key === "?" ||
      e.key === "？" ||
      (e.code === "Slash" && e.shiftKey)
    ) {
      e.preventDefault();
      openHelp();
      return;
    }
    if (
      e.key === "/" ||
      e.key === "、" ||
      (e.code === "Slash" && !e.shiftKey)
    ) {
      e.preventDefault();
      const dashSearch = $<HTMLInputElement>("tuiDashSearch");
      if (dashSearch && activeWin === "dashboard") dashSearch.focus();
      else void openPalette();
      return;
    }
    if (e.key === "L") {
      e.preventDefault();
      toggleLiga();
      return;
    }

    if (pendingKey === "y" && e.key === "y") {
      pendingKey = null;
      e.preventDefault();
      yankUrl();
      return;
    }
    if (pendingKey === "g") {
      pendingKey = null;
      const idx = Math.max(
        0,
        NAV_WINDOWS.findIndex((w) => w.key === activeWin),
      );
      if (e.key === "t") {
        e.preventDefault();
        location.href = NAV_WINDOWS[(idx + 1) % NAV_WINDOWS.length].href;
        return;
      }
      if (e.key === "T") {
        e.preventDefault();
        location.href =
          NAV_WINDOWS[(idx - 1 + NAV_WINDOWS.length) % NAV_WINDOWS.length].href;
        return;
      }
      if (e.key === "g") {
        e.preventDefault();
        if (
          activeWin === "dashboard" ||
          (activeWin === "tags" && document.getElementById("tuiTagsSplit"))
        ) {
          window.dispatchEvent(new CustomEvent("tui:gg"));
        } else if (getNavigableItems().length) {
          moveListCursor(0, 0);
        } else {
          window.scrollTo({ top: 0, behavior: "smooth" });
        }
        return;
      }
    }
    if (pendingKey === "[" && e.key === "[" && activeWin === "article") {
      pendingKey = null;
      e.preventDefault();
      jumpArticleHeading(-1);
      return;
    }
    if (pendingKey === "]" && e.key === "]" && activeWin === "article") {
      pendingKey = null;
      e.preventDefault();
      jumpArticleHeading(1);
      return;
    }
    if (e.key === "g") {
      setPending("g");
      return;
    }
    if (e.key === "y") {
      setPending("y");
      return;
    }
    if (e.key === "[" && activeWin === "article") {
      setPending("[");
      return;
    }
    if (e.key === "]" && activeWin === "article") {
      setPending("]");
      return;
    }

    if (e.key === "]" && activeWin !== "article") {
      e.preventDefault();
      const idx = Math.max(
        0,
        NAV_WINDOWS.findIndex((w) => w.key === activeWin),
      );
      location.href = NAV_WINDOWS[(idx + 1) % NAV_WINDOWS.length].href;
      return;
    }
    if (e.key === "[" && activeWin !== "article") {
      e.preventDefault();
      const idx = Math.max(
        0,
        NAV_WINDOWS.findIndex((w) => w.key === activeWin),
      );
      location.href =
        NAV_WINDOWS[(idx - 1 + NAV_WINDOWS.length) % NAV_WINDOWS.length].href;
      return;
    }

    if (
      activeWin === "dashboard" ||
      (activeWin === "tags" && document.getElementById("tuiTagsSplit"))
    ) {
      return;
    }

    if (activeWin === "article") {
      if (e.key === "j" || e.key === "ArrowDown") {
        e.preventDefault();
        window.scrollBy({ top: 100, behavior: "smooth" });
      } else if (e.key === "k" || e.key === "ArrowUp") {
        e.preventDefault();
        window.scrollBy({ top: -100, behavior: "smooth" });
      } else if (e.key === "d" || (e.key === " " && !e.shiftKey)) {
        e.preventDefault();
        window.scrollBy({ top: window.innerHeight * 0.55, behavior: "smooth" });
      } else if (e.key === "u" || (e.key === " " && e.shiftKey)) {
        e.preventDefault();
        window.scrollBy({ top: -window.innerHeight * 0.55, behavior: "smooth" });
      } else if (e.key === "G") {
        e.preventDefault();
        window.scrollTo({
          top: document.documentElement.scrollHeight,
          behavior: "smooth",
        });
      } else if (e.key === "t") {
        e.preventDefault();
        toggleToc();
      } else if (e.key === "c") {
        e.preventDefault();
        execCommand("comments");
      } else if (e.key === "q") {
        e.preventDefault();
        smartBack();
      } else if (e.key === "p") {
        const prev = document.querySelector<HTMLElement>("[data-article-prev]");
        if (prev) {
          e.preventDefault();
          prev.click();
        }
      } else if (e.key === "n") {
        const next = document.querySelector<HTMLElement>("[data-article-next]");
        if (next) {
          e.preventDefault();
          next.click();
        }
      }
      return;
    }

    if (
      activeWin === "gallery" ||
      activeWin === "links" ||
      activeWin === "archive" ||
      activeWin === "tags"
    ) {
      const cols =
        activeWin === "gallery" || activeWin === "links"
          ? window.innerWidth <= 640
            ? 1
            : window.innerWidth <= 1020
              ? 2
              : 3
          : 1;
      if (e.key === "j" || e.key === "ArrowDown") {
        e.preventDefault();
        moveListCursor(cols);
      } else if (e.key === "k" || e.key === "ArrowUp") {
        e.preventDefault();
        moveListCursor(-cols);
      } else if (e.key === "l" || e.key === "ArrowRight") {
        if (cols > 1) {
          e.preventDefault();
          moveListCursor(1);
        } else {
          const nextPage = document.querySelector<HTMLElement>('a[rel="next"]');
          if (nextPage) {
            e.preventDefault();
            nextPage.click();
          }
        }
      } else if (e.key === "h" || e.key === "ArrowLeft") {
        if (cols > 1) {
          e.preventDefault();
          moveListCursor(-1);
        } else {
          const prevPage = document.querySelector<HTMLElement>('a[rel="prev"]');
          if (prevPage) {
            e.preventDefault();
            prevPage.click();
          }
        }
      } else if (e.key === "G") {
        e.preventDefault();
        const items = getNavigableItems();
        if (items.length) moveListCursor(0, items.length - 1);
      } else if (e.key === "q") {
        e.preventDefault();
        smartBack();
      } else if (e.key === "Enter" && listCursor >= 0) {
        e.preventDefault();
        activateListCursor();
      }
      return;
    }

    if (e.key === "q") {
      e.preventDefault();
      smartBack();
    } else if (e.key === "j") window.scrollBy({ top: 100, behavior: "smooth" });
    else if (e.key === "k") window.scrollBy({ top: -100, behavior: "smooth" });
    else if (e.key === "G")
      window.scrollTo({
        top: document.documentElement.scrollHeight,
        behavior: "smooth",
      });
  });

  setScheme(document.documentElement.dataset.scheme || "tokyonight", true);
  applyLigaUI(true);
  applyProseUI(true);
  updateScrollStatus();
}
