"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Icon, type IconName, Mark } from "@/components/ui/icons";
import { THEME_STORAGE_KEY } from "@/lib/theme";
import { SignOutButton } from "./sign-out";

const OWNER_LINKS: { href: string; label: string; icon: IconName }[] = [
  { href: "/dashboard", label: "Overview", icon: "overview" },
  { href: "/dashboard/packages", label: "Packages", icon: "packages" },
  { href: "/dashboard/vouchers/create", label: "Create vouchers", icon: "vouchers" },
  { href: "/dashboard/vouchers", label: "My vouchers", icon: "vouchers" },
  { href: "/dashboard/transactions", label: "Transactions", icon: "payments" },
  { href: "/dashboard/sessions", label: "Connected devices", icon: "routers" },
  { href: "/dashboard/bindings", label: "Device binding", icon: "routers" },
  { href: "/dashboard/guests", label: "Regular guests", icon: "team" },
  { href: "/dashboard/agents", label: "Voucher agents", icon: "team" },
  { href: "/dashboard/access-points", label: "Access points", icon: "routers" },
  { href: "/dashboard/firmware", label: "Firmware", icon: "settings" },
  { href: "/dashboard/portal", label: "Captive portal", icon: "portal" },
  { href: "/dashboard/account", label: "Account", icon: "settings" },
];

function savedTheme(): "light" | "dark" {
  try {
    return window.localStorage.getItem(THEME_STORAGE_KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

function ThemeSwitch({ onClick }: { onClick: () => void }) {
  return (
    <button className="theme-switch" type="button" onClick={onClick}>
      <span className="theme-switch-when-light">
        <Icon name="moon" size={18} />
        <span className="theme-switch-label">
          <span className="sr-only">Switch to </span>Dark mode
        </span>
      </span>
      <span className="theme-switch-when-dark">
        <Icon name="sun" size={18} />
        <span className="theme-switch-label">
          <span className="sr-only">Switch to </span>Light mode
        </span>
      </span>
    </button>
  );
}

export function WorkspaceShell({
  accountName,
  personName,
  owner,
  children,
}: {
  accountName: string;
  personName: string;
  owner: boolean;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const previousPathname = useRef(pathname);
  const initials = personName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.slice(0, 1))
    .join("")
    .toUpperCase();

  useEffect(() => {
    if (previousPathname.current !== pathname) {
      previousPathname.current = pathname;
      setOpen(false);
    }
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [open]);

  useLayoutEffect(() => {
    const applyTheme = () => {
      document.documentElement.dataset.theme = savedTheme();
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === THEME_STORAGE_KEY || event.key === null) applyTheme();
    };
    applyTheme();
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  function switchTheme() {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // The current page can still switch modes when browser storage is unavailable.
    }
  }

  const links = owner
    ? OWNER_LINKS
    : [{ href: "/dashboard/vouchers", label: "My vouchers", icon: "vouchers" as const }];

  return (
    <div className={`app${open ? " open" : ""}`}>
      <aside className="side" aria-label="Workspace">
        <Link
          className="brand"
          href={owner ? "/dashboard" : "/dashboard/vouchers"}
          aria-label="HashiNet workspace"
        >
          <Mark size={29} />
          <span className="brand-name">HashiNet</span>
        </Link>
        <div className="workspace-label">
          <span className="workspace-dot" aria-hidden="true" />
          <span>{accountName}</span>
        </div>
        <ThemeSwitch onClick={switchTheme} />
        <nav className="nav" aria-label="Workspace navigation">
          {links.map((item, index) => {
            const group = !owner
              ? index === 0
                ? "Voucher inventory"
                : null
              : ((
                  {
                    "/dashboard": "Your workspace",
                    "/dashboard/packages": "Sales",
                    "/dashboard/sessions": "Guests",
                    "/dashboard/access-points": "Network",
                    "/dashboard/account": "Account",
                  } as Record<string, string>
                )[item.href] ?? null);
            const active =
              item.href === "/dashboard" || item.href === "/dashboard/vouchers"
                ? pathname === item.href
                : pathname.startsWith(item.href);
            return (
              <Fragment key={item.href}>
                {group === null ? null : <div className="nav-group">{group}</div>}
                <Link
                  aria-current={active ? "page" : false}
                  className={active ? "on" : ""}
                  href={item.href}
                  onClick={() => setOpen(false)}
                >
                  <Icon name={item.icon} size={17} />
                  <span>{item.label}</span>
                </Link>
              </Fragment>
            );
          })}
        </nav>
        <div className="foot">
          <div className="workspace-person">
            <span className="avatar" aria-hidden="true">
              {initials || "H"}
            </span>
            <span className="workspace-person-text">
              <b>{personName}</b>
              <small>{owner ? "Account owner" : "Voucher agent"}</small>
            </span>
          </div>
          <SignOutButton />
        </div>
      </aside>
      <button
        className="side-scrim"
        type="button"
        aria-label="Close navigation"
        onClick={() => setOpen(false)}
      />
      <header className="topbar">
        <button
          className="mobile-menu-button"
          type="button"
          aria-label="Open navigation"
          onClick={() => setOpen(true)}
        >
          <Icon name="menu" size={20} />
        </button>
        <Mark size={23} />
        <strong>{accountName}</strong>
        <ThemeSwitch onClick={switchTheme} />
      </header>
      <main className="canvas account-content">{children}</main>
    </div>
  );
}
