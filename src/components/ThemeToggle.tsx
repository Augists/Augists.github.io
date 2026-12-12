import { useState, useEffect } from "react";

export default function ThemeToggle() {
  const [theme, setTheme] = useState<"light" | "dark" | "">("");

  useEffect(() => {
    const savedTheme = localStorage.getItem("theme");
    const prefersDark = window.matchMedia(
      "(prefers-color-scheme: dark)",
    ).matches;
    const initialTheme: "light" | "dark" =
      savedTheme === "dark" || savedTheme === "light"
        ? savedTheme
        : prefersDark
          ? "dark"
          : "light";
    setTheme(initialTheme);
    if (document.documentElement.dataset.ui !== "tui") {
      document.documentElement.classList.toggle(
        "light",
        initialTheme === "light",
      );
      document.documentElement.classList.toggle("dark", initialTheme === "dark");
    }
  }, []);

  useEffect(() => {
    if (!theme) return;
    localStorage.setItem("theme", theme);
    if (document.documentElement.dataset.ui !== "tui") {
      document.documentElement.classList.toggle("light", theme === "light");
      document.documentElement.classList.toggle("dark", theme === "dark");
    }
  }, [theme]);

  const toggleTheme = (event: React.MouseEvent<HTMLButtonElement>) => {
    const newTheme: "light" | "dark" = theme === "dark" ? "light" : "dark";

    const transition = (document as any).startViewTransition?.(() =>
      setTheme(newTheme),
    );
    if (!transition) {
      setTheme(newTheme);
      return;
    }

    const x = event.clientX;
    const y = event.clientY;

    transition.ready.then(() => {
      const path = [
        `circle(0% at ${x}px ${y}px)`,
        `circle(150% at ${x}px ${y}px)`,
      ];

      document.documentElement.animate(
        {
          clipPath: theme === "dark" ? path : [...path].reverse(),
        },
        {
          duration: 500,
          easing: "ease-in-out",
          fill: "forwards",
          pseudoElement:
            newTheme === "light"
              ? "::view-transition-new(root)"
              : "::view-transition-old(root)",
        },
      );
    });
  };

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={`切换到${theme === "dark" ? "浅色" : "深色"}模式`}
      aria-pressed={theme === "dark"}
      title={`切换到${theme === "dark" ? "浅色" : "深色"}模式`}
      className="inline-flex h-8 items-center justify-center rounded-full border-[1.5px] border-line px-3 font-mono text-[0.72rem] font-semibold tracking-[0.06em] uppercase text-foreground transition-colors duration-150 hover:bg-foreground hover:text-background select-none"
    >
      {theme === "dark" ? "LIGHT" : "DARK"}
    </button>
  );
}
