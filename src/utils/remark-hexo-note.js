function getNodePlainText(node) {
  if (!node || typeof node !== "object") return "";
  if (typeof node.value === "string") return node.value;
  if (Array.isArray(node.children)) {
    return node.children.map(getNodePlainText).join("");
  }
  return "";
}

function getNoteType(node) {
  if (!node || node.type !== "paragraph" || !node.children?.length) {
    return null;
  }

  const text = getNodePlainText(node).trim();
  const match = text.match(/^\{%\s*note\s*([a-zA-Z]*)?\s*%}$/i);
  return match ? (match[1] ? match[1].toLowerCase() : "note") : null;
}

function isEndNote(node) {
  if (!node || node.type !== "paragraph" || !node.children?.length) {
    return false;
  }
  return /^\{%\s*endnote\s*%}$/i.test(getNodePlainText(node).trim());
}

function isStartCq(node) {
  if (!node || node.type !== "paragraph" || !node.children?.length) {
    return false;
  }
  return /^\{%\s*(?:cq|centerquote)\s*%}$/i.test(getNodePlainText(node).trim());
}

function isEndCq(node) {
  if (!node || node.type !== "paragraph" || !node.children?.length) {
    return false;
  }
  return /^\{%\s*(?:endcq|endcenterquote)\s*%}$/i.test(
    getNodePlainText(node).trim(),
  );
}

/**
 * CommonMark lazy continuation can absorb a `{% endcq %}` line directly into
 * the last text node of a preceding blockquote or paragraph when no blank line
 * separates them. Strip that trailing marker in place and report whether found.
 */
function stripTrailingEndCq(node) {
  if (!node || typeof node !== "object") return false;
  if (node.type === "text" && typeof node.value === "string") {
    const re = /(?:\r?\n)?\s*\{%\s*(?:endcq|endcenterquote)\s*%}\s*$/i;
    if (re.test(node.value)) {
      node.value = node.value.replace(re, "");
      return true;
    }
    return false;
  }
  if (Array.isArray(node.children) && node.children.length > 0) {
    const lastIdx = node.children.length - 1;
    const matched = stripTrailingEndCq(node.children[lastIdx]);
    if (
      matched &&
      node.children[lastIdx].type === "text" &&
      node.children[lastIdx].value === ""
    ) {
      node.children.pop();
    }
    return matched;
  }
  return false;
}

export default function remarkHexoNote() {
  return (tree) => {
    const children = tree.children || [];
    const nextChildren = [];

    for (let idx = 0; idx < children.length; ) {
      const node = children[idx];

      // 1. Hexo {% cq %} ... {% endcq %} centered pull-quote
      if (isStartCq(node)) {
        const collected = [];
        let closed = false;
        let scan = idx + 1;

        while (scan < children.length) {
          const cur = children[scan];
          if (isEndCq(cur)) {
            closed = true;
            scan += 1;
            break;
          }
          if (stripTrailingEndCq(cur)) {
            collected.push(cur);
            closed = true;
            scan += 1;
            break;
          }
          collected.push(cur);
          scan += 1;
        }

        if (closed) {
          const content =
            collected.length === 1 && collected[0].type === "blockquote"
              ? collected[0].children || []
              : collected;
          nextChildren.push({
            type: "blockquote",
            data: {
              hProperties: {
                className: ["hexo-cq"],
              },
            },
            children: content,
          });
          idx = scan;
          continue;
        }

        nextChildren.push(node);
        idx += 1;
        continue;
      }

      // 2. Hexo {% note [type] %} ... {% endnote %} callout
      const noteType = getNoteType(node);
      if (!noteType) {
        nextChildren.push(node);
        idx += 1;
        continue;
      }

      const collected = [];
      idx += 1;
      while (idx < children.length && !isEndNote(children[idx])) {
        collected.push(children[idx]);
        idx += 1;
      }

      if (idx < children.length && isEndNote(children[idx])) {
        idx += 1;
      } else {
        // no matching endnote, keep original marker and collected nodes
        nextChildren.push(node, ...collected);
        continue;
      }

      nextChildren.push({
        type: "blockquote",
        data: {
          hProperties: {
            className: ["note-block", `note-${noteType}`],
          },
        },
        children: collected,
      });
    }

    tree.children = nextChildren;
  };
}
