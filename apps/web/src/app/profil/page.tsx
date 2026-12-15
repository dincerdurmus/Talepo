import { redirect } from "next/navigation";

import { panelReturnPath } from "@/lib/auth/return-path";

export default async function ProfilRedirectPage({
  searchParams,
}: {
  searchParams: Promise<{ sekme?: string | string[] }>;
}) {
  const { sekme } = await searchParams;
  if (typeof sekme === "string") {
    const query = new URLSearchParams({ sekme });
    redirect(panelReturnPath(`/panel/profil?${query}`));
  }
  redirect("/panel/profil");
}
