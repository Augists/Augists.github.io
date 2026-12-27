// @ts-check
import { defineConfig } from "astro/config";
import tailwindcss from "@tailwindcss/vite";
import sitemap from "@astrojs/sitemap";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import remarkHexoNote from "./src/utils/remark-hexo-note.js";
import remarkNormalizeCodeLang from "./src/utils/remark-normalize-code-lang.js";

// https://astro.build/config
export default defineConfig({
  vite: {
    plugins: [tailwindcss()],
  },
  devToolbar: {
    enabled: false,
  },
  integrations: [sitemap()],

  markdown: {
    remarkPlugins: [remarkNormalizeCodeLang, remarkMath, remarkHexoNote],
    rehypePlugins: [rehypeKatex],
    shikiConfig: {
      defaultColor: false,
      themes: {
        light: "github-light-high-contrast",
        dark: "github-dark",
      },
      wrap: true,
    },
  },

  prefetch: {
    prefetchAll: true,
  },

  output: "static",
  site: "https://augists.top",
});
