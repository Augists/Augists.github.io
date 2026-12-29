import fs from "node:fs";
import path from "node:path";

function walkMarkdown(dir) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkMarkdown(full));
    } else if (entry.name.endsWith(".md") || entry.name.endsWith(".mdx")) {
      results.push(full);
    }
  }
  return results;
}

function slugifySegment(segment) {
  return segment
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}_\s-]/gu, "")
    .replace(/\s+/g, "-");
}

function tagToSlug(tag) {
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

function parseFrontmatterMeta(raw) {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return { date: null, updated: null, tags: [] };
  const fm = match[1];

  const parseDateField = (key) => {
    const m = fm.match(new RegExp(`^${key}:\\s*(.+)$`, "m"));
    if (!m) return null;
    const cleaned = m[1].trim().replace(/^["']|["']$/g, "");
    const d = new Date(cleaned);
    return Number.isNaN(d.getTime()) ? null : d;
  };

  const date = parseDateField("date");
  const updated = parseDateField("updated");

  const tags = [];
  const inlineTags = fm.match(/^tags:\s*\[([^\]]*)\]/m);
  if (inlineTags) {
    for (const part of inlineTags[1].split(",")) {
      const t = part.trim().replace(/^["']|["']$/g, "");
      if (t) tags.push(t);
    }
  } else {
    const blockMatch = fm.match(/^tags:\s*(?:\r?\n((?:\s*-\s*.+\r?\n?)+)|([^\r\n]+))/m);
    if (blockMatch) {
      if (blockMatch[1]) {
        for (const line of blockMatch[1].split(/\r?\n/)) {
          const item = line.match(/^\s*-\s*(.+)$/);
          if (item) {
            const t = item[1].trim().replace(/^["']|["']$/g, "");
            if (t) tags.push(t);
          }
        }
      } else if (blockMatch[2]) {
        const t = blockMatch[2].trim().replace(/^["']|["']$/g, "");
        if (t) tags.push(t);
      }
    }
  }

  return { date, updated, tags };
}

function maxDate(existing, candidate) {
  if (!candidate) return existing;
  if (!existing) return candidate;
  return candidate.getTime() > existing.getTime() ? candidate : existing;
}

export function buildSitemapLastmodMap(
  siteUrl = "https://augists.top",
  postsDir = path.resolve("src/content/posts"),
) {
  const base = siteUrl.replace(/\/+$/, "");
  const map = new Map();
  let latestOverall = null;

  for (const file of walkMarkdown(postsDir)) {
    const raw = fs.readFileSync(file, "utf8");
    const { date, updated, tags } = parseFrontmatterMeta(raw);
    const lastmod = updated ?? date;
    if (!lastmod) continue;

    const rel = path
      .relative(postsDir, file)
      .replace(/\.(md|mdx)$/i, "")
      .split(path.sep)
      .map(slugifySegment)
      .join("/");

    const postUrl = `${base}/${rel}/`;
    map.set(postUrl, lastmod);

    latestOverall = maxDate(latestOverall, lastmod);

    if (date) {
      const yearUrl = `${base}/archive/${date.getFullYear()}/1/`;
      map.set(yearUrl, maxDate(map.get(yearUrl), lastmod));
    }

    for (const tag of tags) {
      const tagUrl = `${base}/tags/${tagToSlug(tag)}/1/`;
      map.set(tagUrl, maxDate(map.get(tagUrl), lastmod));
    }
  }

  if (latestOverall) {
    map.set(`${base}/`, latestOverall);
    map.set(`${base}/archive/1/`, latestOverall);
    map.set(`${base}/tags/`, latestOverall);
  }

  return map;
}

/**
 * Keep canonical content & entry-point pages in the sitemap; exclude 404,
 * static redirect stubs (`/archive/`, `/archive/2026/`, `/tags/LINUX/`), and
 * deep pagination pages (`page >= 2`).
 */
export function shouldIncludeInSitemap(pageUrl) {
  const { pathname } = new URL(pageUrl);

  if (pathname === "/404" || pathname === "/404/") return false;

  // Redirect stubs that jump to /1/
  if (pathname === "/archive" || pathname === "/archive/") return false;
  if (/^\/archive\/\d{4}\/?$/.test(pathname)) return false;
  if (/^\/tags\/[^/]+\/?$/.test(pathname)) return false;

  // Deep pagination pages (page >= 2): crawlable via rel=next & links,
  // omitted from sitemap so crawl budget focuses on canonical pages.
  const archivePageMatch = pathname.match(/^\/archive\/(\d+)\/?$/);
  if (archivePageMatch && Number(archivePageMatch[1]) > 1) return false;

  const yearPageMatch = pathname.match(/^\/archive\/\d{4}\/(\d+)\/?$/);
  if (yearPageMatch && Number(yearPageMatch[1]) > 1) return false;

  const tagPageMatch = pathname.match(/^\/tags\/[^/]+\/(\d+)\/?$/);
  if (tagPageMatch && Number(tagPageMatch[1]) > 1) return false;

  return true;
}
