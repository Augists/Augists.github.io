import rss from "@astrojs/rss";
import type { APIContext } from "astro";
import { siteConfig } from "../config/site";
import { getSortedPosts } from "../utils/posts";

export async function GET(context: APIContext) {
  if (!context.site) {
    return new Response("Site is not defined on the request context", {
      status: 500,
    });
  }

  const sorted = await getSortedPosts();
  const lastBuildDate = sorted.length
    ? sorted[0].data.date.toUTCString()
    : new Date().toUTCString();

  return rss({
    title: siteConfig.title,
    description: siteConfig.description,
    site: context.site,
    trailingSlash: false,
    xmlns: { atom: "http://www.w3.org/2005/Atom" },
    customData: [
      `<language>zh-CN</language>`,
      `<lastBuildDate>${lastBuildDate}</lastBuildDate>`,
      `<atom:link href="${siteConfig.url}/rss.xml" rel="self" type="application/rss+xml"/>`,
    ].join(""),
    items: sorted.map((blog) => ({
      title: blog.data.title,
      description: blog.data.description,
      pubDate: blog.data.date,
      author: blog.data.author,
      categories: blog.data.tags,
      link: `/${blog.slug}`,
    })),
  });
}
