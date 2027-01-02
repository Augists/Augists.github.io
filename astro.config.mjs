// @ts-check
import { defineConfig } from "astro/config";
import tailwindcss from "@tailwindcss/vite";
import sitemap from "@astrojs/sitemap";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import remarkHexoNote from "./src/utils/remark-hexo-note.js";
import remarkNormalizeCodeLang from "./src/utils/remark-normalize-code-lang.js";
import remarkDemoteH1 from "./src/utils/remark-demote-h1.js";
import rehypeOptimizeImages from "./src/utils/rehype-optimize-images.js";
import rehypeWrapTables from "./src/utils/rehype-wrap-tables.js";
import {
  buildSitemapLastmodMap,
  shouldIncludeInSitemap,
} from "./src/utils/sitemap-meta.mjs";

const SITE_URL = "https://augists.top";
const sitemapLastmod = buildSitemapLastmodMap(SITE_URL);

// https://astro.build/config
export default defineConfig({
  vite: {
    plugins: [tailwindcss()],
  },
  devToolbar: {
    enabled: false,
  },
  integrations: [
    sitemap({
      filter: shouldIncludeInSitemap,
      namespaces: {
        news: false,
        xhtml: false,
        image: false,
        video: false,
      },
      serialize(item) {
        const lastmod = sitemapLastmod.get(item.url);
        if (lastmod) {
          item.lastmod = lastmod.toISOString();
        }
        return item;
      },
    }),
  ],

  markdown: {
    remarkPlugins: [
      remarkNormalizeCodeLang,
      remarkMath,
      remarkHexoNote,
      remarkDemoteH1,
    ],
    rehypePlugins: [rehypeKatex, rehypeOptimizeImages, rehypeWrapTables],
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

  trailingSlash: "always",
  output: "static",
  site: SITE_URL,
});
