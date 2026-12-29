export interface ClientPost {
  slug: string;
  title: string;
  description: string;
  date: string;
  tags: string[];
  year: number;
  featured: boolean;
  readTime: number;
}

export function escapeHtml(value: string): string {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function tagToSlug(tag: string): string {
  const trimmed = String(tag).trim();
  if (trimmed === "C/C++") return "c-cpp";
  if (trimmed === "TCP/IP") return "tcp-ip";
  if (/^[A-Za-z0-9_-]+$/.test(trimmed)) return trimmed;
  return trimmed
    .toLowerCase()
    .replace(/\+\+/g, "pp")
    .replace(/[/?#%&\s]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

export function postHref(slug: string): string {
  const clean = String(slug).replace(/^\/+|\/+$/g, "");
  return `/${clean}/`;
}

export function tagHref(tag: string, page = 1): string {
  return `/tags/${tagToSlug(tag)}/${page}/`;
}

export function getTagCls(tag: string): string {
  const u = String(tag).toUpperCase();
  if (u.includes("ERR") || u.includes("BUG")) return "err";
  if (u.includes("NET") || u.includes("UB")) return "net";
  if (u.includes("LINUX") || u.includes("TERM")) return "ok";
  if (u.includes("NOTE") || u.includes("PAPER")) return "note";
  if (u.includes("REVIEW")) return "warn";
  return "info";
}

let postsPromise: Promise<ClientPost[]> | null = null;

export function fetchAllPosts(): Promise<ClientPost[]> {
  if (!postsPromise) {
    postsPromise = fetch("/archive/posts.json")
      .then((res) => (res.ok ? res.json() : { posts: [] }))
      .then((data) => (Array.isArray(data?.posts) ? data.posts : []))
      .catch(() => []);
  }
  return postsPromise;
}

const MAPLE_FONT_URLS = [
  "https://cdn.jsdelivr.net/npm/@fontsource/maple-mono@5.2.5/400.css",
  "https://cdn.jsdelivr.net/npm/@fontsource/maple-mono@5.2.5/400-italic.css",
  "https://cdn.jsdelivr.net/npm/@fontsource/maple-mono@5.2.5/600.css",
  "https://cdn.jsdelivr.net/npm/@fontsource/maple-mono@5.2.5/700.css",
];

let mapleFontsLoaded = false;

export function ensureMapleFonts(): void {
  if (mapleFontsLoaded) return;
  mapleFontsLoaded = true;
  if (!document.querySelector('link[data-maple-font]')) {
    const preconnect = document.createElement("link");
    preconnect.rel = "preconnect";
    preconnect.href = "https://cdn.jsdelivr.net";
    preconnect.crossOrigin = "";
    preconnect.setAttribute("data-maple-font", "1");
    document.head.appendChild(preconnect);

    for (const href of MAPLE_FONT_URLS) {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.media = "print";
      link.onload = () => {
        link.media = "all";
      };
      link.href = href;
      link.setAttribute("data-maple-font", "1");
      document.head.appendChild(link);
    }
  }
}
