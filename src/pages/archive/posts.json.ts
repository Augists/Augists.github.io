import type { APIRoute } from "astro";
import { getCollection } from "astro:content";
import type { BlogType } from "../../content.config";

export const GET: APIRoute = async () => {
  const blogs: BlogType[] = await getCollection("posts");
  blogs.sort((a, b) => b.data.date.getTime() - a.data.date.getTime());

  const posts = blogs.map((blog) => {
    const text = blog.body ?? "";
    const cjk = (text.match(/[\u4e00-\u9fa5]/g) ?? []).length;
    const latin = text
      .replace(/[\u4e00-\u9fa5]/g, " ")
      .split(/\s+/)
      .filter(Boolean).length;
    const readTime = Math.max(1, Math.ceil((cjk + latin) / 300));

    return {
      slug: blog.slug,
      title: blog.data.title,
      description: blog.data.description ?? "",
      date: blog.data.date.toISOString(),
      tags: blog.data.tags ?? [],
      year: blog.data.date.getFullYear(),
      featured: Boolean(blog.data.featured),
      readTime,
    };
  });

  return new Response(JSON.stringify({ posts }), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "public, max-age=600",
    },
  });
};
