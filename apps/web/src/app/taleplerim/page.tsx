import { redirect } from "next/navigation";

import { panelReturnPath } from "@/lib/auth/return-path";

export default async function TaleplerimRedirectPage({
  searchParams,
}: {
  searchParams: Promise<{ durum?: string | string[] }>;
}) {
  const { durum } = await searchParams;
  if (typeof durum === "string") {
    const query = new URLSearchParams({ durum });
    redirect(panelReturnPath(`/panel/taleplerim?${query}`));
  }
  redirect("/panel/taleplerim");
}
