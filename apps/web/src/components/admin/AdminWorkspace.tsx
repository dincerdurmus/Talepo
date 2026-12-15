"use client";

import { Activity, useEffect, useSyncExternalStore, type ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { adminHomeSection } from "@/lib/admin-navigation";
import type { PlatformRole } from "@/lib/auth/platform-admin";

function subscribe(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  window.addEventListener("popstate", onChange);
  return () => {
    window.removeEventListener("hashchange", onChange);
    window.removeEventListener("popstate", onChange);
  };
}

export function useAdminSection(role: PlatformRole) {
  const hash = useSyncExternalStore(subscribe, () => location.hash, () => "");
  return adminHomeSection(role, hash);
}

type WorkspacePages = Partial<Record<"overview" | "memberships" | "categories" | "operations" | "reports", ReactNode>>;

// Native anchors retain the original deep links and browser history. Activity
// keeps a partially filled form in memory but stops background effects.
export function AdminWorkspace({ role, pages }: { role: PlatformRole; pages: WorkspacePages }) {
  const section = useAdminSection(role);
  useEffect(() => {
    if (!location.hash) return;
    const panel = document.getElementById(section.icon);
    panel?.focus({ preventScroll: true });
    panel?.scrollIntoView({ block: "start" });
  }, [section]);

  return Object.entries(pages).map(([id, content]) => content && (
    <Activity key={id} mode={id === section.icon ? "visible" : "hidden"}>
      <div id={id} tabIndex={-1} className="admin-workspace-page">
        {id !== "overview" && <div className="admin-workspace-heading">
          <a href="#overview"><ArrowLeft size={15} />Genel bakış</a>
          <h1>{section.label}</h1>
        </div>}
        {content}
      </div>
    </Activity>
  ));
}
