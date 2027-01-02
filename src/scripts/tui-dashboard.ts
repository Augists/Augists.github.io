import {
  escapeHtml,
  fetchAllPosts,
  getTagCls,
  postHref,
  type ClientPost,
} from "./dom";
import "./tui-types";

let initialized = false;

export function initTuiDashboard(): void {
  if (initialized) return;

  const root = document.getElementById("tuiDashboardRoot");
  if (!root) return;
  initialized = true;

  const isTui = () => document.documentElement.dataset.ui === "tui";

  let allPosts: ClientPost[] = [];
  let postsLoaded = false;

  // Seed initial 15 posts from SSR DOM so keyboard navigation works immediately before JSON resolves
  const seedFromDom = (): ClientPost[] => {
    return Array.from(
      root.querySelectorAll<HTMLAnchorElement>("#tuiDashPostList .tui-post-row"),
    ).map((row) => {
      const href = row.getAttribute("href") || "";
      const date = row.querySelector(".tui-row-date")?.textContent?.trim() || "";
      const title =
        row.querySelector(".tui-row-title")?.textContent?.trim() || "";
      const description =
        row.querySelector(".tui-row-excerpt")?.textContent?.trim() || "";
      const tags = Array.from(row.querySelectorAll(".tui-row-tags .mtag")).map(
        (el) => (el.textContent || "").replace(/^\[|\]$/g, ""),
      );
      return {
        slug: href.replace(/^\/+|\/+$/g, ""),
        title,
        description,
        date,
        tags,
        year: Number(date.slice(0, 4)) || 0,
        featured: false,
        readTime: 1,
      };
    });
  };

  allPosts = seedFromDom();
  const totalCountAttr = Number(root.getAttribute("data-total-posts") || allPosts.length);

  const ensurePostsLoaded = async () => {
    if (postsLoaded) return;
    const fetched = await fetchAllPosts();
    if (fetched.length) {
      allPosts = fetched.map((p) => ({
        ...p,
        date: String(p.date || "").slice(0, 10),
      }));
      postsLoaded = true;
      renderPosts();
    }
  };

  const st = {
    pane: 3,
    p1Idx: 0,
    featIdx: 0,
    postIdx: 0,
    p4Idx: 0,
    tag: "*",
    year: "",
    query: "",
  };

  const getFiltered = () => {
    const q = st.query.trim().toLowerCase();
    const list = allPosts.filter((p) => {
      if (st.tag !== "*" && !p.tags.includes(st.tag)) return false;
      if (st.year && String(p.year) !== st.year) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.date.includes(q) ||
        p.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
    return q || st.tag !== "*" || st.year ? list : list.slice(0, 15);
  };

  const renderPanesFocus = () => {
    root.querySelectorAll<HTMLElement>("[data-dash-pane]").forEach((el) => {
      el.classList.toggle(
        "focused",
        Number(el.getAttribute("data-dash-pane")) === st.pane,
      );
    });
    root.querySelectorAll<HTMLElement>("#tuiPane1Btns > *").forEach((el, i) => {
      el.classList.toggle("cursor", st.pane === 1 && i === st.p1Idx);
    });
    root.querySelectorAll<HTMLElement>("[data-feat-idx]").forEach((el, i) => {
      el.classList.toggle("cursor", st.pane === 2 && i === st.featIdx);
    });
    root.querySelectorAll<HTMLElement>("[data-p4-idx]").forEach((el) => {
      const idx = Number(el.getAttribute("data-p4-idx"));
      el.classList.toggle("cursor", st.pane === 4 && idx === st.p4Idx);
    });
    window.__augistsTui?.updateStatusBuf?.(`0::home [pane ${st.pane}]`);
  };

  const renderPosts = () => {
    const list = getFiltered();
    if (st.postIdx >= list.length) st.postIdx = Math.max(0, list.length - 1);

    const meta = document.getElementById("tuiDashPostsMeta");
    const box = document.getElementById("tuiDashPostList");
    const foot = document.getElementById("tuiDashFooterLegend");
    const lbl = document.getElementById("tuiActiveFilterLbl");
    if (lbl) {
      const parts = [
        st.tag !== "*" ? `[${st.tag}]` : "",
        st.year || "",
      ].filter(Boolean);
      lbl.textContent = parts.length ? parts.join(" · ") : "*";
    }

    root.querySelectorAll<HTMLElement>("[data-dir-cat]").forEach((b) => {
      b.classList.toggle("active", b.getAttribute("data-dir-cat") === st.tag);
    });
    root.querySelectorAll<HTMLElement>("[data-dash-tag]").forEach((b) => {
      b.classList.toggle("active", b.getAttribute("data-dash-tag") === st.tag);
    });
    root.querySelectorAll<HTMLElement>("[data-dash-year]").forEach((b) => {
      b.classList.toggle("active", b.getAttribute("data-dash-year") === st.year);
    });

    const total = postsLoaded ? allPosts.length : totalCountAttr;
    if (meta) meta.textContent = `${list.length} / ${total} shown`;
    if (!box) return;

    if (!list.length) {
      const term = escapeHtml(st.query || st.tag);
      box.innerHTML = `<div class="tui-empty">[WARN] 0 matches for "${term}" --&gt; 输入 :noh 清空过滤</div>`;
      if (foot) foot.textContent = "0/0";
      window.__augistsTui?.updateStatusPos?.("0/0");
      return;
    }

    box.innerHTML = list
      .map((p, idx) => {
        const active = idx === st.postIdx;
        const tagsHtml = p.tags
          .slice(0, 3)
          .map(
            (t) =>
              `<span class="mtag ${getTagCls(t)}">[${escapeHtml(t)}]</span>`,
          )
          .join("");
        return `
          <a class="tui-post-row ${active ? "cursor" : ""}" href="${escapeHtml(postHref(p.slug))}" data-post-idx="${idx}">
            <span class="tui-row-ptr">${active ? "==>" : "  ·"}</span>
            <time class="tui-row-date" datetime="${escapeHtml(p.date)}">${escapeHtml(p.date)}</time>
            <div class="tui-row-main">
              <span class="tui-row-title">${escapeHtml(p.title)}</span>
              ${p.description ? `<div class="tui-row-excerpt">${escapeHtml(p.description)}</div>` : ""}
            </div>
            <div class="tui-row-tags">${tagsHtml}</div>
          </a>`;
      })
      .join("");

    if (foot)
      foot.textContent = `${st.postIdx + 1}/${list.length} :: j/k move · Enter ==> [Z]`;
    window.__augistsTui?.updateStatusPos?.(`${st.postIdx + 1}/${list.length}`);
  };

  /* Bind mouse controls */
  root.querySelectorAll<HTMLElement>("[data-dash-pane]").forEach((p) => {
    p.addEventListener("click", () => {
      st.pane = Number(p.getAttribute("data-dash-pane"));
      renderPanesFocus();
    });
  });

  document.getElementById("tuiPaneLigaBtn")?.addEventListener("click", (e) => {
    e.stopPropagation();
    window.__augistsTui?.toggleLiga?.();
  });
  document.getElementById("tuiDashColoBtn")?.addEventListener("click", (e) => {
    e.stopPropagation();
    window.__augistsTui?.cycleScheme?.();
  });

  const searchInp = document.getElementById(
    "tuiDashSearch",
  ) as HTMLInputElement | null;
  const clearBtn = document.getElementById("tuiDashClearBtn");
  searchInp?.addEventListener("focus", () => {
    window.__augistsTui?.setMode?.("SEARCH");
    void ensurePostsLoaded();
  });
  searchInp?.addEventListener("blur", () =>
    window.__augistsTui?.setMode?.("NORMAL"),
  );
  searchInp?.addEventListener("input", () => {
    st.query = searchInp.value;
    clearBtn?.classList.toggle("hidden", !st.query);
    st.postIdx = 0;
    renderPosts();
    void ensurePostsLoaded();
  });
  clearBtn?.addEventListener("click", () => {
    st.query = "";
    if (searchInp) searchInp.value = "";
    clearBtn.classList.add("hidden");
    st.postIdx = 0;
    renderPosts();
  });

  root.querySelectorAll<HTMLElement>("[data-dir-cat]").forEach((btn) => {
    btn.addEventListener("click", () => {
      st.tag = btn.getAttribute("data-dir-cat") || "*";
      st.postIdx = 0;
      renderPosts();
      void ensurePostsLoaded();
      window.__augistsTui?.setEcho?.(
        `filter |> ${st.tag === "*" ? "~/*" : "[" + st.tag + "]"}`,
        "ok",
      );
    });
  });

  const scrollPostsPaneOnMobile = () => {
    if (window.innerWidth <= 1020) {
      const postsPane = root.querySelector<HTMLElement>('[data-dash-pane="3"]');
      if (postsPane) {
        const y = postsPane.getBoundingClientRect().top + window.scrollY - 46;
        window.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
      }
    }
  };

  root.querySelectorAll<HTMLElement>("[data-dash-tag]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const t = btn.getAttribute("data-dash-tag") || "*";
      st.tag = st.tag === t ? "*" : t;
      st.postIdx = 0;
      renderPosts();
      void ensurePostsLoaded();
      window.__augistsTui?.setEcho?.(
        st.tag === "*" ? "tag filter cleared" : `filter |> [${st.tag}]`,
        "ok",
      );
      if (st.tag !== "*") scrollPostsPaneOnMobile();
    });
  });

  root.querySelectorAll<HTMLElement>("[data-dash-year]").forEach((row) => {
    row.addEventListener("click", () => {
      const yr = row.getAttribute("data-dash-year") || "";
      st.year = st.year === yr ? "" : yr;
      st.postIdx = 0;
      renderPosts();
      void ensurePostsLoaded();
      window.__augistsTui?.setEcho?.(
        st.year ? `year == ${st.year}` : "year filter cleared",
        "ok",
      );
      if (st.year) scrollPostsPaneOnMobile();
    });
  });

  window.addEventListener("tui:noh", () => {
    st.tag = "*";
    st.year = "";
    st.query = "";
    if (searchInp) searchInp.value = "";
    clearBtn?.classList.add("hidden");
    st.postIdx = 0;
    renderPosts();
  });

  window.addEventListener("tui:gg", () => {
    st.pane = 3;
    st.postIdx = 0;
    renderPanesFocus();
    renderPosts();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  /* Dashboard keyboard engine */
  document.addEventListener("keydown", (e) => {
    if (e.defaultPrevented || !isTui()) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const ae = document.activeElement;
    if (ae && (ae.tagName === "INPUT" || ae.tagName === "TEXTAREA")) return;
    if (document.getElementById("tuiPaletteModal")?.classList.contains("open"))
      return;
    if (document.getElementById("tuiHelpModal")?.classList.contains("open"))
      return;

    if (e.key === "Escape" && (st.tag !== "*" || st.year || st.query)) {
      e.preventDefault();
      window.dispatchEvent(new CustomEvent("tui:noh"));
      window.__augistsTui?.setEcho?.("[INFO] Search & tag filters cleared", "ok");
      return;
    }

    if (["1", "2", "3", "4"].includes(e.key)) {
      e.preventDefault();
      st.pane = Number(e.key);
      renderPanesFocus();
      return;
    }
    if (e.key === "Tab") {
      e.preventDefault();
      const order = [1, 4, 2, 3];
      st.pane = order[(order.indexOf(st.pane) + (e.shiftKey ? 3 : 1)) % 4];
      renderPanesFocus();
      return;
    }
    if (e.key === "h" || e.key === "ArrowLeft") {
      e.preventDefault();
      if (st.pane === 2) st.pane = 1;
      else if (st.pane === 3) st.pane = 4;
      renderPanesFocus();
      return;
    }
    if (e.key === "l" || e.key === "ArrowRight") {
      e.preventDefault();
      if (st.pane === 1) st.pane = 2;
      else if (st.pane === 4) st.pane = 3;
      renderPanesFocus();
      return;
    }

    const p1Count = root.querySelectorAll("#tuiPane1Btns > *").length;
    const featCount = root.querySelectorAll("[data-feat-idx]").length;
    const p4Count = root.querySelectorAll("[data-p4-idx]").length;
    const list = getFiltered();

    if (e.key === "j" || e.key === "ArrowDown") {
      e.preventDefault();
      if (st.pane === 1) {
        st.p1Idx = (st.p1Idx + 1) % p1Count;
        renderPanesFocus();
      } else if (st.pane === 2) {
        st.featIdx = (st.featIdx + 1) % featCount;
        renderPanesFocus();
      } else if (st.pane === 4) {
        st.p4Idx = (st.p4Idx + 1) % p4Count;
        renderPanesFocus();
      } else if (list.length) {
        st.postIdx = Math.min(list.length - 1, st.postIdx + 1);
        renderPosts();
        document
          .querySelector("#tuiDashPostList .tui-post-row.cursor")
          ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }
      return;
    }
    if (e.key === "k" || e.key === "ArrowUp") {
      e.preventDefault();
      if (st.pane === 1) {
        st.p1Idx = (st.p1Idx - 1 + p1Count) % p1Count;
        renderPanesFocus();
      } else if (st.pane === 2) {
        st.featIdx = (st.featIdx - 1 + featCount) % featCount;
        renderPanesFocus();
      } else if (st.pane === 4) {
        st.p4Idx = (st.p4Idx - 1 + p4Count) % p4Count;
        renderPanesFocus();
      } else if (list.length) {
        st.postIdx = Math.max(0, st.postIdx - 1);
        renderPosts();
        document
          .querySelector("#tuiDashPostList .tui-post-row.cursor")
          ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }
      return;
    }
    if (e.key === "G") {
      e.preventDefault();
      st.pane = 3;
      if (list.length) {
        st.postIdx = list.length - 1;
        renderPanesFocus();
        renderPosts();
        document
          .querySelector("#tuiDashPostList .tui-post-row.cursor")
          ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      if (st.pane === 1) {
        root.querySelectorAll<HTMLElement>("#tuiPane1Btns > *")[st.p1Idx]?.click();
      } else if (st.pane === 2) {
        root.querySelectorAll<HTMLElement>("[data-feat-idx]")[st.featIdx]?.click();
      } else if (st.pane === 4) {
        root.querySelector<HTMLElement>(`[data-p4-idx="${st.p4Idx}"]`)?.click();
      } else if (list[st.postIdx]) {
        location.href = postHref(list[st.postIdx].slug);
      }
    }
  });

  renderPanesFocus();
  renderPosts();

  // Warm the shared /archive/posts.json cache during idle time
  if (typeof window.requestIdleCallback === "function") {
    window.requestIdleCallback(() => void ensurePostsLoaded(), { timeout: 2000 });
  } else {
    window.setTimeout(() => void ensurePostsLoaded(), 400);
  }
}
