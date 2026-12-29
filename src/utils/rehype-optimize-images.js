/**
 * Optimize `<img>` tags inside rendered Markdown posts for SEO, accessibility,
 * and Core Web Vitals:
 * - Adds `decoding="async"` on all images and `loading="lazy"` after the first
 *   image (preserving LCP if an article opens with a hero image).
 * - Adds `referrerpolicy="no-referrer"` on external `http(s)` images so hotlink-
 *   protected third-party image hosts (e.g. Sina / CSDN) still render cleanly.
 * - Populates missing or empty `alt` attributes from readable filenames or the
 *   post title (works for both Markdown images and raw HTML `<img>` blocks).
 */
export default function rehypeOptimizeImages() {
  return (tree, vfile) => {
    const postTitle = String(
      vfile?.data?.astro?.frontmatter?.title ?? "",
    ).trim();
    let imgIndex = 0;

    walk(tree, (node) => {
      if (node.type === "element" && node.tagName === "img") {
        const props = (node.properties ??= {});
        const src = typeof props.src === "string" ? props.src : "";

        if (!props.decoding) {
          props.decoding = "async";
        }
        if (imgIndex > 0 && !props.loading) {
          props.loading = "lazy";
        }
        if (
          /^https?:\/\//i.test(src) &&
          !props.referrerPolicy &&
          !props.referrerpolicy
        ) {
          props.referrerPolicy = "no-referrer";
        }
        if (
          props.alt === undefined ||
          props.alt === null ||
          String(props.alt).trim() === ""
        ) {
          props.alt = deriveAltText(src, postTitle, imgIndex);
        }

        imgIndex += 1;
      } else if (
        node.type === "raw" &&
        typeof node.value === "string" &&
        /<img\b/i.test(node.value)
      ) {
        node.value = node.value.replace(
          /<img\b((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/gi,
          (_full, attrs, selfClose) => {
          const srcMatch = attrs.match(/\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
          const src = srcMatch ? (srcMatch[1] ?? srcMatch[2] ?? srcMatch[3] ?? "") : "";
          const altMatch = attrs.match(/\balt\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
          let nextAttrs = attrs;

          if (!altMatch) {
            const alt = escapeAttr(deriveAltText(src, postTitle, imgIndex));
            nextAttrs += ` alt="${alt}"`;
          } else if (!(altMatch[1] ?? altMatch[2] ?? "").trim()) {
            const alt = escapeAttr(deriveAltText(src, postTitle, imgIndex));
            nextAttrs = nextAttrs.replace(
              /\balt\s*=\s*(?:"[^"]*"|'[^']*')/i,
              `alt="${alt}"`,
            );
          }

          if (!/\bdecoding\s*=/i.test(nextAttrs)) {
            nextAttrs += ' decoding="async"';
          }
          if (imgIndex > 0 && !/\bloading\s*=/i.test(nextAttrs)) {
            nextAttrs += ' loading="lazy"';
          }
          if (
            /^https?:\/\//i.test(src) &&
            !/\breferrerpolicy\s*=/i.test(nextAttrs)
          ) {
            nextAttrs += ' referrerpolicy="no-referrer"';
          }

          imgIndex += 1;
          return `<img${nextAttrs}${selfClose}>`;
        });
      }
    });
  };
}

function deriveAltText(src, postTitle, index) {
  const readable = extractReadableFilename(src);
  if (readable) {
    return postTitle ? `${postTitle} - ${readable}` : readable;
  }
  return postTitle ? `${postTitle} 配图 ${index + 1}` : `文章配图 ${index + 1}`;
}

function extractReadableFilename(src) {
  if (!src) return "";
  try {
    const pathname = src.startsWith("http")
      ? new URL(src).pathname
      : src.split(/[?#]/)[0];
    const base = decodeURIComponent(pathname.split("/").pop() || "");
    const stem = base.replace(/\.[a-z0-9]{2,5}$/i, "").trim();
    if (!stem || stem.length < 3 || stem.length > 60) return "";

    // Reject camera timestamps, UUIDs, pure hex/random hashes, or generic prefixes
    if (
      /^[0-9a-f]{6,}$/i.test(stem) ||
      /^(img|image|photo|pic|screenshot|screen[_ -]?shot|wechat|wx|pasted|clipboard|oip|th)[_ -]?[\d.-]*$/i.test(
        stem,
      ) ||
      /^\d{4}[-_.]?\d{2}[-_.]?\d{2}/.test(stem) ||
      /^photo_\d{4}/i.test(stem) ||
      /^[A-Za-z0-9]{12,}$/.test(stem) ||
      !/[a-zA-Z\u4e00-\u9fa5]{2,}/.test(stem)
    ) {
      return "";
    }

    const cleaned = stem.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
    // Require at least one recognizable word (>= 3 letters or >= 2 CJK chars)
    if (!/[a-zA-Z]{3,}|[\u4e00-\u9fa5]{2,}/.test(cleaned)) return "";
    return cleaned;
  } catch {
    return "";
  }
}

function escapeAttr(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function walk(node, fn) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const child of node) walk(child, fn);
    return;
  }
  fn(node);
  if (Array.isArray(node.children)) {
    for (const child of node.children) walk(child, fn);
  }
}
