import { createMarkdownProcessor } from "@astrojs/markdown-remark";
import remarkDemoteH1 from "./remark-demote-h1.js";
import remarkHexoNote from "./remark-hexo-note.js";
import remarkNormalizeCodeLang from "./remark-normalize-code-lang.js";

/**
 * Maximum number of latest posts included in RSS 2.0 and Atom feeds.
 * Keeps full-text feeds compact and fast for Mailchimp RSS campaigns and feed readers.
 */
export const FEED_ITEM_LIMIT = 5;

let processorPromise: ReturnType<typeof createMarkdownProcessor> | null = null;

function getFeedMarkdownProcessor() {
  if (!processorPromise) {
    processorPromise = createMarkdownProcessor({
      syntaxHighlight: false,
      remarkPlugins: [remarkNormalizeCodeLang, remarkHexoNote, remarkDemoteH1],
    });
  }
  return processorPromise;
}

function toAbsoluteFeedUrl(
  rawUrl: string,
  baseUrl: string,
  entryUrl: string,
): string {
  const trimmed = rawUrl.trim();
  if (
    !trimmed ||
    trimmed.startsWith("#") ||
    /^(?:https?:|mailto:|tel:|data:|javascript:)/i.test(trimmed)
  ) {
    return rawUrl;
  }
  if (trimmed.startsWith("//")) {
    return `https:${trimmed}`;
  }
  try {
    const anchor = trimmed.startsWith("/") ? `${baseUrl}/` : entryUrl;
    return new URL(trimmed, anchor).toString();
  } catch {
    return rawUrl;
  }
}

/**
 * Strip XML 1.0 illegal control characters so generated RSS/Atom XML always
 * validates cleanly across strict parsers (W3C, Mailchimp, Apple/Inoreader).
 */
export function stripInvalidXmlChars(value: string): string {
  // eslint-disable-next-line no-control-regex
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "");
}

/**
 * Render a post's Markdown body into clean, email- and feed-reader-safe HTML
 * with relative image/link URLs resolved to absolute URLs.
 */
export async function renderFeedHtml(
  markdown: string | undefined,
  baseUrl: string,
  entryUrl: string,
): Promise<string> {
  if (!markdown?.trim()) return "";

  const processor = await getFeedMarkdownProcessor();
  const { code } = await processor.render(markdown);
  const normalizedBase = baseUrl.replace(/\/+$/, "");

  const sanitized = code
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(
      /\b(href|src)=(["'])([^"']+)\2/gi,
      (_match, attr: string, quote: string, val: string) => {
        const resolved = toAbsoluteFeedUrl(val, normalizedBase, entryUrl);
        return `${attr}=${quote}${resolved}${quote}`;
      },
    )
    .trim();

  return stripInvalidXmlChars(sanitized);
}
