import { useState } from "react";

export default function CopyButton() {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
    setTimeout(() => setStatus("idle"), 2000);
  };

  const label =
    status === "copied"
      ? "COPIED ✓"
      : status === "failed"
        ? "FAILED"
        : "COPY LINK";

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label="复制文章链接"
      className={`editorial-pill text-[0.72rem] ${
        status === "copied" ? "is-active" : ""
      }`}
    >
      {label}
    </button>
  );
}
