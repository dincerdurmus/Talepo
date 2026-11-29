import { NextResponse } from "next/server";

import { isLocalRequestPreview } from "@/server/request/local-preview";
import { UNRESOLVED_CATEGORY_SLUG } from "@/lib/request/raw-input";

export async function GET() {
  if (isLocalRequestPreview()) {
    const { REQUEST_CATEGORIES } = await import("@/lib/request-category-engine");
    const categories = REQUEST_CATEGORIES.map((c) => ({ slug: c.id, name: c.label, description: c.description }));
    return NextResponse.json({ ok: true, preview: true, categories, slugs: categories.map((c) => c.slug) }, { headers: { "Cache-Control": "no-store" } });
  }
  const { prisma } = await import("@/lib/prisma");
  const categories = await prisma.category.findMany({
    where: { isActive: true, slug: { not: UNRESOLVED_CATEGORY_SLUG } },
    select: { slug: true, name: true, description: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
  return NextResponse.json({ ok: true, categories, slugs: categories.map((category) => category.slug) }, { headers: { "Cache-Control": "no-store" } });
}
