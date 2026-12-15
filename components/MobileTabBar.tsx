"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { CATEGORIES } from "@/lib/data";

// App-style bottom navigation for phones (hidden from md up, where the header
// menu takes over). Rendered as a sibling of <header>, never inside it: the
// header uses backdrop-filter, which would trap a position:fixed child.

type Tab = {
  href: string;
  label: string;
  match: (path: string) => boolean;
  icon: ReactNode;
  prefetch?: boolean;
};

const svgProps = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
  className: "h-6 w-6",
} as const;

const under = (path: string, base: string) =>
  path === base || path.startsWith(`${base}/`);

const KNOWLEDGE_PATHS = ["/blog", "/articles", ...CATEGORIES.map((c) => c.href)];

const TABS: Tab[] = [
  {
    href: "/",
    label: "หน้าแรก",
    match: (p) => p === "/",
    icon: (
      <svg {...svgProps}>
        <path d="M4 11l8-7 8 7" />
        <path d="M6 10v10h12V10" />
        <path d="M10 20v-6h4v6" />
      </svg>
    ),
  },
  {
    href: "/blog",
    label: "ความรู้",
    match: (p) => KNOWLEDGE_PATHS.some((base) => under(p, base)),
    icon: (
      <svg {...svgProps}>
        <path d="M5 4h10a3 3 0 013 3v13H8a3 3 0 01-3-3V4z" />
        <path d="M9 9h5M9 13h5" />
      </svg>
    ),
  },
  {
    href: "/tools",
    label: "เครื่องมือ",
    match: (p) => under(p, "/tools") || under(p, "/farm-dashboard"),
    icon: (
      <svg {...svgProps}>
        <rect x="5" y="3" width="14" height="18" rx="2" />
        <path d="M8 7h8M8 12h2M12 12h2M8 16h2M12 16h2M16 12v4" />
      </svg>
    ),
  },
  {
    href: "/products",
    label: "สินค้า",
    match: (p) => under(p, "/products"),
    prefetch: false,
    icon: (
      <svg {...svgProps}>
        <path d="M4 8l8-4 8 4-8 4-8-4z" />
        <path d="M4 8v8l8 4 8-4V8M12 12v8" />
      </svg>
    ),
  },
];

const DAILY_LINKS = [
  { href: "/weather", icon: "⛅", label: "อากาศเพื่อการเกษตร" },
  { href: "/prices", icon: "📈", label: "ราคาสินค้าเกษตร" },
  { href: "/farm-dashboard", icon: "🧑‍🌾", label: "แดชบอร์ดเกษตรกร" },
  { href: "/search", icon: "🔍", label: "ค้นหาความรู้" },
];

const MORE_LINKS = [
  { href: "/tanks", label: "ถังเพื่อการเกษตร" },
  { href: "/data-sources", label: "แหล่งข้อมูลของเรา" },
  { href: "/about", label: "เกี่ยวกับเว็บ" },
];

const itemClass =
  "flex min-h-[56px] flex-1 flex-col items-center justify-center gap-0.5 px-1 text-[11px] leading-normal";
const sheetLinkClass =
  "flex min-h-[48px] items-center gap-2 rounded-2xl bg-mist px-3 text-sm font-medium text-ink active:bg-linen";

export default function MobileTabBar() {
  const pathname = usePathname() ?? "/";
  // The sheet belongs to the page it was opened on, so navigating closes it.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;
  const close = () => setOpenOn(null);
  const sheetRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenOn(null);
    };
    document.addEventListener("keydown", onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    sheetRef.current?.querySelector<HTMLElement>("a")?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  return (
    <>
      {open && (
        <div
          className="fixed inset-0 z-50 md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="เมนูทั้งหมด"
        >
          <button
            type="button"
            aria-label="ปิดเมนู"
            className="absolute inset-0 bg-black/50"
            onClick={close}
          />
          <div
            ref={sheetRef}
            className="absolute inset-x-0 bottom-0 max-h-[85vh] overflow-y-auto rounded-t-[24px] bg-paper px-4 pt-3"
            style={{ paddingBottom: "calc(4.5rem + env(safe-area-inset-bottom))" }}
          >
            <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-ash" aria-hidden />

            <p className="eyebrow mb-2">ใช้ทุกวัน</p>
            <ul className="grid grid-cols-2 gap-2">
              {DAILY_LINKS.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} onClick={close} className={sheetLinkClass}>
                    <span aria-hidden>{link.icon}</span>
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>

            <p className="eyebrow mb-2 mt-5">หมวดความรู้</p>
            <ul className="grid grid-cols-2 gap-2">
              {CATEGORIES.map((category) => (
                <li key={category.href}>
                  <Link href={category.href} onClick={close} className={sheetLinkClass}>
                    <span aria-hidden>{category.icon}</span>
                    {category.title}
                  </Link>
                </li>
              ))}
            </ul>

            <p className="eyebrow mb-2 mt-5">เพิ่มเติม</p>
            <ul className="grid grid-cols-2 gap-2">
              {MORE_LINKS.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} onClick={close} className={sheetLinkClass}>
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      <nav
        aria-label="เมนูแอป"
        className="fixed inset-x-0 bottom-0 z-[60] border-t border-linen bg-paper md:hidden print:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <ul className="flex">
          {TABS.map((tab) => {
            const active = !open && tab.match(pathname);
            return (
              <li key={tab.href} className="flex flex-1">
                <Link
                  href={tab.href}
                  prefetch={tab.prefetch}
                  onClick={close}
                  aria-current={active ? "page" : undefined}
                  className={`${itemClass} ${active ? "font-bold text-ink" : "text-stone"}`}
                >
                  <span
                    className={`grid h-7 w-14 place-items-center rounded-full transition-colors ${
                      active ? "bg-lime-canopy" : ""
                    }`}
                  >
                    {tab.icon}
                  </span>
                  {tab.label}
                </Link>
              </li>
            );
          })}
          <li className="flex flex-1">
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setOpenOn(open ? null : pathname)}
              className={`${itemClass} ${open ? "font-bold text-ink" : "text-stone"}`}
            >
              <span
                className={`grid h-7 w-14 place-items-center rounded-full transition-colors ${
                  open ? "bg-lime-canopy" : ""
                }`}
              >
                <svg {...svgProps}>
                  <path d="M4 7h16M4 12h16M4 17h16" />
                </svg>
              </span>
              เมนู
            </button>
          </li>
        </ul>
      </nav>
    </>
  );
}
