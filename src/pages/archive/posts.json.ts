import type { APIRoute } from "astro";
import { getSortedPosts, toPostSummary } from "../../utils/posts";

export const GET: APIRoute = async () => {
  const blogs = await getSortedPosts();
  const posts = blogs.map((blog) => {
    const summary = toPostSummary(blog);
    return {
      slug: summary.slug,
      title: summary.title,
      description: summary.description,
      date: summary.isoDate,
      tags: summary.tags,
      year: summary.year,
      featured: summary.featured,
      readTime: summary.readTime,
    };
  });

  return new Response(JSON.stringify({ posts }), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "public, max-age=600",
    },
  });
};
