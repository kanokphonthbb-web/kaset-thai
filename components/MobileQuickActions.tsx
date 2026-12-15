import Link from "next/link";

// Phone-only shortcut grid under the home hero card: the things a farmer opens
// most often, one tap away. Larger screens keep the hero buttons and header nav.
const ACTIONS = [
  { href: "/weather", icon: "⛅", label: "อากาศ" },
  { href: "/prices", icon: "📈", label: "ราคาวันนี้" },
  { href: "/tools/calendar", icon: "📅", label: "ปฏิทินปลูก" },
  { href: "/tools/plant-cost", icon: "🧮", label: "คิดต้นทุน" },
  { href: "/plants", icon: "🌱", label: "ปลูกพืช" },
  { href: "/animals", icon: "🐔", label: "เลี้ยงสัตว์" },
  { href: "/fishery", icon: "🐟", label: "ประมง" },
  { href: "/diseases", icon: "🦠", label: "โรคและการดูแล" },
];

export default function MobileQuickActions() {
  return (
    <nav aria-label="ทางลัด" className="px-4 pt-5 md:hidden">
      <ul className="grid grid-cols-4 gap-x-2 gap-y-4">
        {ACTIONS.map((action) => (
          <li key={action.href}>
            <Link
              href={action.href}
              className="flex flex-col items-center gap-1.5 text-center text-xs font-medium leading-normal text-ink"
            >
              <span
                aria-hidden
                className="grid h-14 w-14 place-items-center rounded-2xl bg-mist text-2xl"
              >
                {action.icon}
              </span>
              {action.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
