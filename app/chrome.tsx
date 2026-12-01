"use client";
import { useEffect } from "react";
import { usePathname } from "next/navigation";

export function Nav() {
  const path = usePathname();
  return (
    <nav className="nav" aria-label="Main">
      <a href="/" aria-current={path === "/" ? "page" : undefined}>Upload roster</a>
      <a href="/campaigns" aria-current={path === "/campaigns" || path.startsWith("/runs/") ? "page" : undefined}>Your campaigns</a>
      <a href="/glowleaf-template.xlsx" download>Template</a>
    </nav>
  );
}

/** One observer for section reveals and the word-by-word tagline; runs once per element. */
export function Motion() {
  const path = usePathname();
  useEffect(() => {
    document.documentElement.classList.add("js");
    const watch = (sel: string, cls: string, rootMargin: string) => {
      const io = new IntersectionObserver((entries) => {
        for (const e of entries) if (e.isIntersecting) { e.target.classList.add(cls); io.unobserve(e.target); }
      }, { rootMargin });
      document.querySelectorAll(sel).forEach((el) => io.observe(el));
      return io;
    };
    // sections reveal as soon as they enter; tagline words light up as they cross a line 35% above the fold
    const a = watch(".reveal:not(.in)", "in", "0px");
    const b = watch(".tagline .w:not(.on)", "on", "0px 0px -35% 0px");
    return () => { a.disconnect(); b.disconnect(); };
  }, [path]);
  return null;
}
