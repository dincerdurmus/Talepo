import { redirect } from "next/navigation";

export default async function TaleplerRedirectPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    // The explorer expects one value per filter. Private search text stays out of sign-in.
    if (typeof value === "string" && /^(?:tab|q|category|focus|interest|city|district|taxonomyLeaf|taxonomyNode|leafExact|urgent|since|from|budgetMin|budgetMax|brand|excludedBrand|edit)$/.test(key)) {
      query.set(key, value);
    }
  }
  if (query.size) redirect(`/panel/talepler?${query}`);
  redirect("/panel/talepler");
}
