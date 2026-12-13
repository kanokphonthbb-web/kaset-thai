"use client";

import Link from "next/link";
import { useState } from "react";
import { NAV_LINKS } from "@/lib/data";

export default function Header() {
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-50 border-b border-linen bg-paper/90 backdrop-blur">
      <div className="container-x">
        <div className="flex items-center justify-between gap-4 py-3 2xl:grid 2xl:grid-cols-[1fr_auto_1fr] 2xl:gap-y-2">
          {/* Wordmark */}
          <Link
            href="/"
            className="flex items-center gap-2.5 2xl:col-start-2"
            aria-label="เกษตรกรไทย หน้าแรก"
          >
            <span className="text-2xl" aria-hidden>
              🌾
            </span>
            <span className="leading-tight">
              <span className="block whitespace-nowrap font-display text-lg font-bold text-ink">
                เกษตรกรไทย
              </span>
              <span className="hidden max-w-[13rem] text-xs 2xl:max-w-none text-stone sm:block">
                ปลูกเป็น เลี้ยงเป็น ทำเกษตรให้มีรายได้
              </span>
            </span>
          </Link>

          {/* Desktop nav */}
          <nav className="hidden items-center justify-between gap-0 2xl:order-last 2xl:col-span-3 2xl:flex 2xl:w-full 2xl:border-t 2xl:border-linen 2xl:pt-2" aria-label="เมนูหลัก">
            {NAV_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                prefetch={link.href === "/products" ? false : undefined}
                className="whitespace-nowrap rounded-full px-2 py-2 text-sm font-medium text-stone transition-colors hover:bg-linen hover:text-ink"
              >
                {link.label}
              </Link>
            ))}
          </nav>

          <div className="flex items-center gap-2 2xl:col-start-3 2xl:row-start-1 2xl:justify-self-end">
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              className="grid h-11 w-11 place-items-center rounded-full border border-ink text-ink 2xl:hidden"
              aria-expanded={open}
              aria-controls="mobile-menu"
              aria-label={open ? "ปิดเมนู" : "เปิดเมนู"}
            >
              <span className="text-xl">{open ? "✕" : "☰"}</span>
            </button>
          </div>
        </div>
      </div>

      {open && (
        <nav
          id="mobile-menu"
          className="border-t border-linen bg-paper 2xl:hidden"
          aria-label="เมนูมือถือ"
        >
          <div className="container-x grid gap-1 py-3">
            {NAV_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                prefetch={link.href === "/products" ? false : undefined}
                onClick={() => setOpen(false)}
                className="flex min-h-[48px] items-center rounded-full px-4 text-base font-medium text-ink hover:bg-linen"
              >
                {link.label}
              </Link>
            ))}
            <Link
              href="/search"
              onClick={() => setOpen(false)}
              className="btn-primary mt-2 w-full"
            >
              🔍 ค้นหาความรู้
            </Link>
          </div>
        </nav>
      )}
    </header>
  );
}
