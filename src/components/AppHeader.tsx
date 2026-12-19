import Link from "next/link";
import { Compass, Gamepad2, WandSparkles } from "lucide-react";
import { WalletButton } from "./wallet/WalletButton";

const links = [
  { href: "/explore", label: "Keşfet", icon: Compass, id: "explore" },
  { href: "/create", label: "Stüdyo", icon: WandSparkles, id: "create" },
  { href: "/preview", label: "Oyun alanı", icon: Gamepad2, id: "preview" },
] as const;

export function AppHeader({ active }: { active: "create" | "preview" | "explore" }) {
  return (
    <header className="app-header">
      <Link href="/explore" className="brand" aria-label="StarkForge">
        <svg width="34" height="36" viewBox="0 0 34 36" fill="currentColor" aria-hidden="true">
          <path d="M12 2H34L27 10H15L12 14H28L12 34H1L12 21H0Z" />
        </svg>
        <span>
          Stark<span>Forge</span>
        </span>
      </Link>
      <nav>
        {links.map(({ href, label, icon: Icon, id }) => (
          <Link key={href} href={href} aria-current={active === id ? "page" : undefined}>
            <Icon size={17} /> {label}
          </Link>
        ))}
      </nav>
      <span className="header-note">
        Starknet <span>Sepolia</span>
      </span>
      <WalletButton />
    </header>
  );
}
