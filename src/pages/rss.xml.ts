import rss from "@astrojs/rss";
import type { APIContext } from "astro";
import { siteConfig } from "../config/site";
import { FEED_ITEM_LIMIT, renderFeedHtml } from "../utils/feed";
import {
  buildMetaDescription,
  escapeXml,
  getSortedPosts,
  postHref,
} from "../utils/posts";

export async function GET(context: APIContext) {
  if (!context.site) {
    return new Response("Site is not defined on the request context", {
      status: 500,
    });
  }

  const baseUrl = context.site.toString().replace(/\/$/, "");
  const sorted = (await getSortedPosts()).slice(0, FEED_ITEM_LIMIT);
  const lastBuildDate = sorted.length
    ? (sorted[0].data.updated ?? sorted[0].data.date).toUTCString()
    : new Date().toUTCString();

  const items = await Promise.all(
    sorted.map(async (blog) => {
      const link = postHref(blog.slug);
      const entryUrl = `${baseUrl}${link}`;
      const content = await renderFeedHtml(blog.body, baseUrl, entryUrl);

      return {
        title: blog.data.title,
        description: buildMetaDescription(
          blog.data.description,
          blog.body,
          blog.data.title,
          240,
        ),
        content,
        pubDate: blog.data.date,
        categories: blog.data.tags,
        link,
        customData: `<dc:creator>${escapeXml(blog.data.author || siteConfig.author)}</dc:creator>`,
      };
    }),
  );

  return rss({
    title: siteConfig.homeTitle,
    description: siteConfig.description,
    site: context.site,
    trailingSlash: true,
    xmlns: {
      atom: "http://www.w3.org/2005/Atom",
      dc: "http://purl.org/dc/elements/1.1/",
    },
    customData: [
      `<language>zh-CN</language>`,
      `<lastBuildDate>${lastBuildDate}</lastBuildDate>`,
      `<atom:link href="${siteConfig.url}/rss.xml" rel="self" type="application/rss+xml"/>`,
    ].join(""),
    items,
  });
}
