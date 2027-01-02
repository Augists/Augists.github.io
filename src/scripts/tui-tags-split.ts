import {
  escapeHtml,
  fetchAllPosts,
  postHref,
  tagHref,
  type ClientPost,
} from "./dom";
import "./tui-types";

let initialized = false;

export async function initTuiTagsSplit(): Promise<void> {
  if (initialized) return;

  const root = document.getElementById("tuiTagsSplit");
  if (!root) return;
  initialized = true;

  const isTui = () => document.documentElement.dataset.ui === "tui";

  let focusCol: "left" | "right" = "left";
  let tagIdx = 0;
  let postIdx = 0;
  let tags: Array<[string, ClientPost[]]> = [];

  const getTagButtons = () =>
    Array.from(
      root.querySelectorAll<HTMLButtonElement>("#tuiTagsCol [data-ti]"),
    );

  const syncTagColumnDom = () => {
    getTagButtons().forEach((btn, i) => {
      const active = i === tagIdx;
      btn.classList.toggle("cursor", active);
      const ptr = btn.querySelector<HTMLElement>(".tui-tag-ptr");
      if (ptr) ptr.textContent = active ? "==> " : "    ";
    });
  };

  const render = () => {
    document
      .getElementById("tuiTagsLeft")
      ?.classList.toggle("focused", focusCol === "left");
    document
      .getElementById("tuiTagsRight")
      ?.classList.toggle("focused", focusCol === "right");

    syncTagColumnDom();

    if (!tags.length) return;
    if (tagIdx >= tags.length) tagIdx = Math.max(0, tags.length - 1);
    const [tagName, tagPosts] = tags[tagIdx];
    if (postIdx >= tagPosts.length) postIdx = Math.max(0, tagPosts.length - 1);

    const title = document.getElementById("tuiTagsPreviewTitle");
    if (title) {
      title.innerHTML = `posts :: <span class="mtag note">[${escapeHtml(tagName)}]</span> (${tagPosts.length})`;
    }
    const link = document.getElementById("tuiTagsDirectLink");
    if (link) link.setAttribute("href", tagHref(tagName, 1));

    const listBox = document.getElementById("tuiTagsPostList");
    if (listBox) {
      listBox.innerHTML = tagPosts
        .map(
          (p, i) => `
          <a class="tui-post-row ${focusCol === "right" && i === postIdx ? "cursor" : ""}" href="${escapeHtml(postHref(p.slug))}">
            <span class="tui-row-ptr">${focusCol === "right" && i === postIdx ? "==>" : "-->"}</span>
            <time class="tui-row-date" datetime="${escapeHtml(p.date)}">${escapeHtml(p.date)}</time>
            <div class="tui-row-main">
              <span class="tui-row-title">${escapeHtml(p.title)}</span>
              ${p.description ? `<div class="tui-row-excerpt">${escapeHtml(p.description)}</div>` : ""}
            </div>
          </a>`,
        )
        .join("");
    }
    window.__augistsTui?.updateStatusPos?.(`${tagIdx + 1}/${tags.length}`);
  };

  // Bind click handlers immediately on SSR buttons (preserving focus & scrollTop)
  getTagButtons().forEach((btn) => {
    btn.addEventListener("click", () => {
      tagIdx = Number(btn.getAttribute("data-ti") || "0");
      postIdx = 0;
      focusCol = "left";
      render();
    });
  });

  const posts = await fetchAllPosts();
  const byTag: Record<string, ClientPost[]> = {};

  for (const post of posts) {
    const normalized: ClientPost = {
      ...post,
      date: String(post.date || "").slice(0, 10),
    };
    for (const tag of post.tags || []) {
      if (!byTag[tag]) byTag[tag] = [];
      byTag[tag].push(normalized);
    }
  }

  tags = Object.entries(byTag).sort((a, b) => {
    if (b[1].length !== a[1].length) return b[1].length - a[1].length;
    return a[0].localeCompare(b[0]);
  });

  if (!tags.length) return;

  window.addEventListener("tui:gg", () => {
    if (focusCol === "left") {
      tagIdx = 0;
      postIdx = 0;
    } else {
      postIdx = 0;
    }
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  document.addEventListener("keydown", (e) => {
    if (e.defaultPrevented || !isTui()) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const ae = document.activeElement;
    if (ae && (ae.tagName === "INPUT" || ae.tagName === "TEXTAREA")) return;
    if (document.getElementById("tuiPaletteModal")?.classList.contains("open"))
      return;
    if (document.getElementById("tuiHelpModal")?.classList.contains("open"))
      return;

    const tagPosts = tags[tagIdx][1];
    if (e.key === "G") {
      e.preventDefault();
      if (focusCol === "left") {
        tagIdx = tags.length - 1;
        postIdx = 0;
      } else {
        postIdx = Math.max(0, tagPosts.length - 1);
      }
      render();
      document
        .querySelector(
          focusCol === "left"
            ? ".tui-tag-list-item.cursor"
            : "#tuiTagsPostList .tui-post-row.cursor",
        )
        ?.scrollIntoView({ block: "nearest" });
      return;
    }
    if (e.key === "q") {
      e.preventDefault();
      location.href = "/";
      return;
    }
    if (e.key === "l" || e.key === "ArrowRight") {
      e.preventDefault();
      focusCol = "right";
      render();
    } else if (e.key === "h" || e.key === "ArrowLeft") {
      e.preventDefault();
      focusCol = "left";
      render();
    } else if (e.key === "j" || e.key === "ArrowDown") {
      e.preventDefault();
      if (focusCol === "left") {
        tagIdx = (tagIdx + 1) % tags.length;
        postIdx = 0;
      } else {
        postIdx = Math.min(tagPosts.length - 1, postIdx + 1);
      }
      render();
      document
        .querySelector(
          focusCol === "left"
            ? ".tui-tag-list-item.cursor"
            : "#tuiTagsPostList .tui-post-row.cursor",
        )
        ?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "k" || e.key === "ArrowUp") {
      e.preventDefault();
      if (focusCol === "left") {
        tagIdx = (tagIdx - 1 + tags.length) % tags.length;
        postIdx = 0;
      } else {
        postIdx = Math.max(0, postIdx - 1);
      }
      render();
      document
        .querySelector(
          focusCol === "left"
            ? ".tui-tag-list-item.cursor"
            : "#tuiTagsPostList .tui-post-row.cursor",
        )
        ?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (focusCol === "left") {
        focusCol = "right";
        render();
      } else if (tagPosts[postIdx]) {
        location.href = postHref(tagPosts[postIdx].slug);
      }
    }
  });

  render();
}
