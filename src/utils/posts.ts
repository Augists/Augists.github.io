import { getCollection } from "astro:content";
import type { BlogType } from "../content.config";
import { siteConfig } from "../config/site";

export interface PostSummary {
  slug: string;
  title: string;
  description: string;
  date: string;
  isoDate: string;
  year: number;
  tags: string[];
  featured: boolean;
  readTime: number;
}

export interface RelatedPost {
  slug: string;
  title: string;
  description: string;
  date: string;
  isoDate: string;
  tags: string[];
  readTime: number;
}

export function countWords(body: string | undefined): number {
  const text = body ?? "";
  const cjk = (text.match(/[\u4e00-\u9fa5]/g) ?? []).length;
  const latin = text
    .replace(/[\u4e00-\u9fa5]/g, " ")
    .split(/\s+/)
    .filter(Boolean).length;
  return cjk + latin;
}

export function calculateReadTime(body: string | undefined): number {
  return Math.max(1, Math.ceil(countWords(body) / 300));
}

export function formatIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Normalize a path or URL to a canonical trailing-slash URL matching GitHub Pages
 * directory serving and `@astrojs/sitemap` output. File paths (e.g. `.xml`, `.png`)
 * are preserved without a trailing slash.
 */
export function toCanonicalUrl(
  pathOrUrl: string,
  base: string = siteConfig.url,
): string {
  const parsed = new URL(pathOrUrl, base);
  const pathname = parsed.pathname;
  const hasFileExt = /\/[^/]+\.[a-z0-9]{1,8}$/i.test(pathname);
  if (!hasFileExt && !pathname.endsWith("/")) {
    parsed.pathname = `${pathname}/`;
  }
  parsed.search = "";
  parsed.hash = "";
  return parsed.toString();
}

export function postHref(slug: string): string {
  const clean = slug.replace(/^\/+|\/+$/g, "");
  return `/${clean}/`;
}

/**
 * Convert a tag name into a filesystem- and URL-safe path segment.
 * Plain ASCII tags (e.g. LINUX, SMALL_TALK) keep their exact original segment
 * to preserve existing URLs, while tags containing `/` or `+` (e.g. C/C++, TCP/IP)
 * map to clean slugs so static hosts like GitHub Pages never choke on `%2F`.
 */
export function tagToSlug(tag: string): string {
  const trimmed = tag.trim();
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

export function tagHref(tag: string, page = 1): string {
  return `/tags/${tagToSlug(tag)}/${page}/`;
}

export function archiveHref(page = 1, year?: string | number): string {
  return year !== undefined ? `/archive/${year}/${page}/` : `/archive/${page}/`;
}

/**
 * Clean raw frontmatter descriptions migrated from Hexo (which often contain
 * `<br>`, `<i>`, or inline Markdown markers) into crisp plain text while
 * preserving literal `<` comparisons such as `< 8.0`.
 */
export function sanitizeDescription(raw: string | undefined): string {
  if (!raw) return "";
  return raw
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<\/?[a-zA-Z][a-zA-Z0-9-]*(?:\s+[^<>]*)?\/?>/g, "")
    .replace(/!\[[^\]]*\]\([^)]+\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/(?:^|\s)-\s*\[[ xX]\]\s*/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function truncateText(text: string, maxLen = 155): string {
  if (text.length <= maxLen) return text;
  const slice = text.slice(0, maxLen - 1);
  // Avoid cutting mid-ASCII-word if there is a clean space near the end
  const lastSpace = slice.lastIndexOf(" ");
  const hasCjkTail = /[\u4e00-\u9fa5\u3000-\u303f\uff00-\uffef]/.test(
    slice.slice(-4),
  );
  const cut =
    !hasCjkTail && lastSpace > maxLen * 0.72
      ? slice.slice(0, lastSpace)
      : slice;
  return `${cut.replace(/[，。、；：,.;:\-—\s]+$/, "")}…`;
}

/**
 * Extract a clean plain-text excerpt from Markdown post body as a fallback
 * when frontmatter description is missing, too brief, or duplicated boilerplate.
 */
export function extractExcerpt(
  body: string | undefined,
  maxLen = 145,
): string {
  if (!body) return "";
  const plain = body
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/~~~[\s\S]*?~~~/g, " ")
    .replace(/\{%[\s\S]*?%\}/g, " ")
    .replace(/\$\$[\s\S]*?\$\$/g, " ")
    .replace(/\$(?!\s)[^\n$]+?(?<!\s)\$/g, " ")
    .replace(/!\[[^\]]*\]\([^)]+\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/<\/?[a-zA-Z][a-zA-Z0-9-]*(?:\s+[^<>]*)?\/?>/g, " ")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^>\s?/gm, "")
    .replace(/^\s*[-*+]\s+(?:\[[ xX]\]\s*)?/gm, "")
    .replace(/^\s*\d+\.\s+/gm, "")
    .replace(/^\s*[-*_]{3,}\s*$/gm, " ")
    .replace(/[*_~`|>]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return truncateText(plain, maxLen);
}

const GENERIC_DESC_PATTERNS = [
  /^paper note$/i,
  /^study notes? of mit courses\b/i,
];

/**
 * Produce a unique, clean SEO meta description (plain text, <= 155 chars)
 * suitable for `<meta name="description">`, Open Graph, JSON-LD, and feeds.
 */
export function buildMetaDescription(
  rawDescription: string | undefined,
  body: string | undefined,
  title: string,
  maxLen = 155,
): string {
  const clean = sanitizeDescription(rawDescription);
  const isGeneric = GENERIC_DESC_PATTERNS.some((re) => re.test(clean));
  const isTooShort =
    !clean ||
    clean.length < 18 ||
    clean.toLowerCase() === title.trim().toLowerCase();

  if (!isGeneric && !isTooShort) {
    return truncateText(clean, maxLen);
  }

  const excerpt = extractExcerpt(body, maxLen);
  if (!clean) {
    return truncateText(excerpt || title, maxLen);
  }

  if (isGeneric) {
    const prefix = `${title} — ${clean}`;
    if (excerpt && prefix.length < maxLen - 24) {
      return truncateText(`${prefix}。${excerpt}`, maxLen);
    }
    return truncateText(prefix, maxLen);
  }

  // Short non-generic description: enrich with clean body excerpt
  if (excerpt) {
    const base =
      clean.toLowerCase() === title.trim().toLowerCase()
        ? `${title}：${excerpt}`
        : `${clean} — ${excerpt}`;
    return truncateText(base, maxLen);
  }

  return truncateText(`${title} — ${clean}`, maxLen);
}

export function hasMathContent(
  body: string | undefined,
  mathjaxFlag?: boolean,
): boolean {
  if (mathjaxFlag) return true;
  if (!body) return false;
  // Strip fenced code blocks and inline code before probing for LaTeX math
  const stripped = body
    .replace(/```[\s\S]*?```/g, "")
    .replace(/`[^`\n]+`/g, "");
  return /\$\$[\s\S]+?\$\$|\$(?!\s)[^\n$]+?(?<!\s)\$/.test(stripped);
}

export async function getSortedPosts(): Promise<BlogType[]> {
  const blogs = await getCollection("posts");
  return blogs.sort((a, b) => b.data.date.getTime() - a.data.date.getTime());
}

export function toPostSummary(blog: BlogType): PostSummary {
  return {
    slug: blog.slug,
    title: blog.data.title,
    description: sanitizeDescription(blog.data.description),
    date: formatIsoDate(blog.data.date),
    isoDate: blog.data.date.toISOString(),
    year: blog.data.date.getUTCFullYear(),
    tags: Array.isArray(blog.data.tags) ? blog.data.tags : [],
    featured: Boolean(blog.data.featured),
    readTime: blog.data.readTime ?? calculateReadTime(blog.body),
  };
}

export function getRelatedPosts(
  current: BlogType,
  allPosts: BlogType[],
  limit = 4,
): RelatedPost[] {
  const currentTags = new Set(current.data.tags ?? []);
  if (currentTags.size === 0) return [];

  const tagFrequency = new Map<string, number>();
  for (const post of allPosts) {
    for (const tag of post.data.tags ?? []) {
      tagFrequency.set(tag, (tagFrequency.get(tag) ?? 0) + 1);
    }
  }

  const currentFolder = current.slug.split("/").slice(0, -1).join("/");

  const scored = allPosts
    .filter((post) => post.slug !== current.slug)
    .map((post) => {
      let score = 0;
      for (const tag of post.data.tags ?? []) {
        if (currentTags.has(tag)) {
          const freq = tagFrequency.get(tag) ?? 1;
          score += 1 / Math.log2(freq + 2);
        }
      }
      if (score > 0) {
        const folder = post.slug.split("/").slice(0, -1).join("/");
        if (folder && folder === currentFolder) {
          score += 0.35;
        }
      }
      return { post, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => {
      if (Math.abs(b.score - a.score) > 1e-6) return b.score - a.score;
      return b.post.data.date.getTime() - a.post.data.date.getTime();
    })
    .slice(0, limit);

  return scored.map(({ post }) => ({
    slug: post.slug,
    title: post.data.title,
    description: buildMetaDescription(
      post.data.description,
      post.body,
      post.data.title,
      110,
    ),
    date: formatIsoDate(post.data.date),
    isoDate: post.data.date.toISOString(),
    tags: post.data.tags ?? [],
    readTime: post.data.readTime ?? calculateReadTime(post.body),
  }));
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function safeJsonForScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}
