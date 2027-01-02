/**
 * Wrap top-level Markdown `<table>` elements in `<div class="table-scroll">` so
 * wide tables scroll cleanly horizontally at EVERY viewport width (mobile,
 * tablet, and desktop) while narrow tables keep standard `display: table; width: 100%`.
 */
export default function rehypeWrapTables() {
  return (tree) => {
    wrapInNode(tree);
  };
}

function wrapInNode(node) {
  if (!node || typeof node !== "object" || !Array.isArray(node.children)) {
    return;
  }

  for (let i = 0; i < node.children.length; i++) {
    const child = node.children[i];
    if (!child || typeof child !== "object") continue;

    if (
      child.type === "element" &&
      child.tagName === "table" &&
      !(
        node.type === "element" &&
        node.tagName === "div" &&
        Array.isArray(node.properties?.className) &&
        node.properties.className.includes("table-scroll")
      )
    ) {
      node.children[i] = {
        type: "element",
        tagName: "div",
        properties: { className: ["table-scroll"] },
        children: [child],
      };
      continue;
    }

    if (
      child.type === "raw" &&
      typeof child.value === "string" &&
      /<table\b/i.test(child.value) &&
      !child.value.includes("table-scroll")
    ) {
      child.value = child.value.replace(
        /<table\b[\s\S]*?<\/table>/gi,
        (match) => `<div class="table-scroll">${match}</div>`,
      );
      continue;
    }

    wrapInNode(child);
  }
}
