import Link from "next/link";
import { FernMark } from "@/components/fern-mark";
import { BoltIcon, CardsIcon, GridIcon, PlusIcon, TargetIcon } from "@/components/icons";
import { LogoutButton } from "@/components/logout-button";
import { SoundToggle } from "@/components/sound-effects";
import { PronunciationSettingsMenu } from "@/components/pronunciation";

type Section = "words" | "review" | "practice" | "gre" | "add";

type TopbarProps = {
  active?: Section;
  dueCount?: number;
  reviewedToday?: number;
};

const NAV: { key: Section; href: string; label: string; Icon: typeof GridIcon }[] = [
  { key: "words", href: "/", label: "Words", Icon: GridIcon },
  { key: "review", href: "/review", label: "Review", Icon: CardsIcon },
  { key: "practice", href: "/practice", label: "Practice", Icon: BoltIcon },
  { key: "gre", href: "/gre", label: "GRE Practice", Icon: TargetIcon },
  { key: "add", href: "/words/new", label: "Add", Icon: PlusIcon },
];

export function Topbar({ active, dueCount, reviewedToday }: TopbarProps) {
  return (
    <>
      <header className="topbar">
        <Link className="brand" href="/">
          <FernMark className="brand-mark" size={32} />
          <span>Fern</span>
        </Link>
        <nav aria-label="Primary" className="topbar-nav">
          {NAV.map(({ key, href, label, Icon }) => (
            <Link
              aria-current={active === key ? "page" : undefined}
              className={`nav-pill${active === key ? " is-active" : ""}`}
              href={href}
              key={key}
            >
              <Icon size={18} />
              {label}
              {key === "review" && typeof dueCount === "number" && dueCount > 0 && (
                <span className="nav-count" aria-label={`${dueCount} due`}>{dueCount}</span>
              )}
            </Link>
          ))}
        </nav>
        <div className="topbar-end">
          {typeof reviewedToday === "number" && (
            <span className="topbar-meta">{reviewedToday} reviewed today</span>
          )}
          <SoundToggle />
          <PronunciationSettingsMenu />
          <LogoutButton />
        </div>
      </header>
      <nav aria-label="Primary mobile" className="tabbar">
        {NAV.map(({ key, href, label, Icon }) => (
          <Link
            aria-current={active === key ? "page" : undefined}
            className={`tab${active === key ? " is-active" : ""}${key === "add" ? " tab-add" : ""}`}
            href={href}
            key={key}
          >
            <span className="tab-icon">
              <Icon size={22} />
              {key === "review" && typeof dueCount === "number" && dueCount > 0 && (
                <span className="tab-dot" aria-label={`${dueCount} due`}>{dueCount}</span>
              )}
            </span>
            <span>{key === "gre" ? "GRE" : label}</span>
          </Link>
        ))}
      </nav>
    </>
  );
}
