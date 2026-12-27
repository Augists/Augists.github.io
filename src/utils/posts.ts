import { getCollection } from "astro:content";
import type { BlogType } from "../content.config";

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

export function calculateReadTime(body: string | undefined): number {
  const text = body ?? "";
  const cjk = (text.match(/[\u4e00-\u9fa5]/g) ?? []).length;
  const latin = text
    .replace(/[\u4e00-\u9fa5]/g, " ")
    .split(/\s+/)
    .filter(Boolean).length;
  return Math.max(1, Math.ceil((cjk + latin) / 300));
}

export function formatIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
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
  return `/tags/${tagToSlug(tag)}/${page}`;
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
    description: blog.data.description ?? "",
    date: formatIsoDate(blog.data.date),
    isoDate: blog.data.date.toISOString(),
    year: blog.data.date.getFullYear(),
    tags: Array.isArray(blog.data.tags) ? blog.data.tags : [],
    featured: Boolean(blog.data.featured),
    readTime: blog.data.readTime ?? calculateReadTime(blog.body),
  };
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
