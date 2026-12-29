import { defineCollection, z } from "astro:content";

const posts = defineCollection({
  type: "content",
  schema: () =>
    z.object({
      title: z
        .string()
        .transform((value) =>
          value
            .replace(/<br\s*\/?>/gi, ": ")
            .replace(/\s+/g, " ")
            .trim(),
        ),
      description: z.string().default(""),
      date: z.coerce.date(),
      updated: z.coerce.date().optional(),
      author: z.string().default("Augists"),
      image: z.string().optional(),
      tags: z
        .array(z.string())
        .or(z.string())
        .optional()
        .transform((value) =>
          typeof value === "string" ? [value] : value ?? [],
        ),
      featured: z.boolean().default(false),
      editable: z.boolean().default(false),
      readTime: z.number().optional(),
      mathjax: z.boolean().optional(),
      password: z.string().optional(),
    }),
});

export const collections = { posts };

export type BlogType = import("astro:content").CollectionEntry<"posts">;
