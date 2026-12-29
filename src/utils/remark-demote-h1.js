/**
 * Demote Markdown headings by one level whenever an article body contains an
 * `# H1` heading, since `BlogLayout.astro` already renders the page `<h1>`.
 * This guarantees strictly one `<h1>` per post and ensures top-level body
 * sections are picked up by the h2/h3 Table of Contents.
 */
export default function remarkDemoteH1() {
  return (tree) => {
    let hasH1 = false;
    visitHeadings(tree, (node) => {
      if (node.depth === 1) hasH1 = true;
    });

    if (!hasH1) return;

    visitHeadings(tree, (node) => {
      node.depth = Math.min(6, (node.depth || 1) + 1);
    });
  };
}

function visitHeadings(node, fn) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const child of node) visitHeadings(child, fn);
    return;
  }
  if (node.type === "heading") {
    fn(node);
  }
  if (Array.isArray(node.children)) {
    for (const child of node.children) visitHeadings(child, fn);
  }
}
