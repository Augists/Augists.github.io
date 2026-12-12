import { useEffect, useState } from "react";

export default function ScrollProgressBar() {
  const [scrollPercent, setScrollPercent] = useState(0);

  useEffect(() => {
    const handleScroll = () => {
      const { scrollTop, scrollHeight, clientHeight } =
        document.documentElement;
      const total = scrollHeight - clientHeight;
      const scrolled = total > 0 ? Math.min(100, Math.max(0, (scrollTop / total) * 100)) : 0;
      setScrollPercent(scrolled);
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    handleScroll();
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  return (
    <div
      data-scroll-progress
      className="pointer-events-none fixed top-0 left-0 z-40 w-full"
    >
      <div
        className="h-[2.5px] bg-accent transition-[width] duration-75 ease-out"
        style={{ width: `${scrollPercent}%` }}
      />
    </div>
  );
}
