import type { APIRoute } from "astro";
import { siteConfig } from "../config/site";
import { FEED_ITEM_LIMIT, renderFeedHtml } from "../utils/feed";
import {
  buildMetaDescription,
  escapeXml,
  getSortedPosts,
  postHref,
} from "../utils/posts";

export const GET: APIRoute = async ({ site }) => {
  const baseUrl = (site ?? new URL(siteConfig.url)).toString().replace(/\/$/, "");
  const sorted = (await getSortedPosts()).slice(0, FEED_ITEM_LIMIT);
  const updated = sorted.length
    ? (sorted[0].data.updated ?? sorted[0].data.date).toISOString()
    : new Date().toISOString();

  const entries = (
    await Promise.all(
      sorted.map(async (blog) => {
        const entryUrl = `${baseUrl}${postHref(blog.slug)}`;
        const published = blog.data.date.toISOString();
        const modified = (blog.data.updated ?? blog.data.date).toISOString();
        const summary = buildMetaDescription(
          blog.data.description,
          blog.body,
          blog.data.title,
          240,
        );
        const contentHtml = await renderFeedHtml(blog.body, baseUrl, entryUrl);
        const categories = (blog.data.tags ?? [])
          .map((tag) => `    <category term="${escapeXml(tag)}" />`)
          .join("\n");

        return [
          "  <entry>",
          `    <title>${escapeXml(blog.data.title)}</title>`,
          `    <link href="${escapeXml(entryUrl)}" rel="alternate" type="text/html" />`,
          `    <id>${escapeXml(entryUrl)}</id>`,
          `    <published>${published}</published>`,
          `    <updated>${modified}</updated>`,
          `    <author><name>${escapeXml(blog.data.author || siteConfig.author)}</name></author>`,
          `    <summary type="text">${escapeXml(summary)}</summary>`,
          contentHtml
            ? `    <content type="html">${escapeXml(contentHtml)}</content>`
            : "",
          categories,
          "  </entry>",
        ]
          .filter(Boolean)
          .join("\n");
      }),
    )
  ).join("\n");

  const xml = [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<feed xmlns="http://www.w3.org/2005/Atom">',
    `  <title>${escapeXml(siteConfig.homeTitle)}</title>`,
    `  <subtitle>${escapeXml(siteConfig.description)}</subtitle>`,
    `  <link href="${escapeXml(`${baseUrl}/atom.xml`)}" rel="self" type="application/atom+xml" />`,
    `  <link href="${escapeXml(`${baseUrl}/`)}" rel="alternate" type="text/html" />`,
    `  <id>${escapeXml(`${baseUrl}/`)}</id>`,
    `  <updated>${updated}</updated>`,
    `  <author><name>${escapeXml(siteConfig.author)}</name></author>`,
    entries,
    "</feed>",
  ].join("\n");

  return new Response(xml, {
    headers: {
      "content-type": "application/atom+xml; charset=utf-8",
    },
  });
};
