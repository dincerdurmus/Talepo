import { hasAdminPermission, type AdminPermission, type PlatformRole } from "@/lib/auth/platform-admin";

export const adminGroups = ["Günlük işler", "Hesaplar", "Katalog", "Operasyon", "Raporlar"] as const;
export type AdminNavigationItem = {
  href: string;
  label: string;
  icon: "overview" | "users" | "memberships" | "companies" | "requests" | "review" | "offers" | "categories" | "operations" | "health" | "notifications" | "curation" | "notes" | "ai" | "learning" | "reports";
  group: (typeof adminGroups)[number];
  permission: AdminPermission;
};

const navigation: AdminNavigationItem[] = [
  { href: "/admin", label: "Genel bakış", icon: "overview", group: "Günlük işler", permission: "admin.view" },
  { href: "/admin/inceleme", label: "İncelemedeki talepler", icon: "review", group: "Günlük işler", permission: "moderation.view" },
  { href: "/admin/requests", label: "Talepler", icon: "requests", group: "Günlük işler", permission: "requests.view" },
  { href: "/admin/offers", label: "Teklifler", icon: "offers", group: "Günlük işler", permission: "offers.view" },
  { href: "/admin/users", label: "Kullanıcılar", icon: "users", group: "Hesaplar", permission: "users.view" },
  { href: "/admin#memberships", label: "Üyelik ve yetkiler", icon: "memberships", group: "Hesaplar", permission: "users.view" },
  { href: "/admin/companies", label: "Firmalar", icon: "companies", group: "Hesaplar", permission: "analytics.view" },
  { href: "/admin#categories", label: "Kategoriler", icon: "categories", group: "Katalog", permission: "categories.manage" },
  { href: "/admin/curation", label: "Varlık kürasyonu", icon: "curation", group: "Katalog", permission: "analytics.view" },
  { href: "/admin/ogrenme", label: "Maira’nın öğrenme listesi", icon: "learning", group: "Katalog", permission: "categories.manage" },
  { href: "/admin#operations", label: "Operasyon merkezi", icon: "operations", group: "Operasyon", permission: "admin.view" },
  { href: "/admin/notifications", label: "Bildirim akışı", icon: "notifications", group: "Operasyon", permission: "analytics.view" },
  { href: "/admin/notlar", label: "İç notlar", icon: "notes", group: "Operasyon", permission: "admin.view" },
  { href: "/admin#reports", label: "Dönem karşılaştırması", icon: "reports", group: "Raporlar", permission: "analytics.view" },
  { href: "/admin/health", label: "Platform sağlığı", icon: "health", group: "Raporlar", permission: "analytics.view" },
  { href: "/admin/yapay-zeka", label: "Maira ve API bütçesi", icon: "ai", group: "Raporlar", permission: "analytics.view" },
];

// Visibility follows the existing page gates. The server remains authoritative.
export function getAdminNavigation(role: PlatformRole) {
  return navigation.filter((item) => hasAdminPermission(role, item.permission));
}

export function adminHomeSection(role: PlatformRole, hash: string) {
  return hash.startsWith("#") && getAdminNavigation(role).find(item => item.href === "/admin" + hash) || navigation[0];
}

export const foldAdminSearch = (text: string) => text.toLocaleLowerCase("tr-TR").normalize("NFD").replace(/\p{M}/gu, "").replaceAll("ı", "i");
export function filterAdminMenu(role: PlatformRole, query: string) {
  const terms = foldAdminSearch(query.trim()).split(/\s+/);
  return getAdminNavigation(role).filter(item => {
    const text = foldAdminSearch(item.group + " " + item.label + (item.icon === "ai" ? " Yapay zekâ maliyeti OpenAI kredi paketleri" : ""));
    return terms.every(term => text.includes(term));
  });
}

export const adminRoleLabels: Record<PlatformRole, string> = {
  USER: "Kullanıcı", SUPPORT: "Destek", MODERATOR: "Moderatör", ANALYST: "Analist", ADMIN: "Yönetici", SUPER_ADMIN: "Süper yönetici",
};

// A case may outlive its subject, or refer to content outside the viewer's role.
export function moderationSubjectHref(permissions: readonly string[], item: {
  subjectType: string; subjectId: string; contentModeration: object | null;
}) {
  if (!item.contentModeration || !item.subjectId) return null;
  const section = item.subjectType === "REQUEST" ? "requests" : item.subjectType === "OFFER" ? "offers" : null;
  if (!section || !permissions.includes(section + ".view")) return null;
  return `/admin/${section}/${encodeURIComponent(item.subjectId)}`;
}
