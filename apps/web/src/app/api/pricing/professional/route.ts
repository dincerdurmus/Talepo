import { PROFESSIONAL_MONTHLY_USD } from "@/lib/membership/pricing-config";
import { getProfessionalQuote } from "@/server/billing/professional-quote";

export async function GET() {
  const quote = await getProfessionalQuote();
  return Response.json({ usd: PROFESSIONAL_MONTHLY_USD, quote }, {
    headers: { "Cache-Control": quote ? "public, max-age=300" : "public, max-age=30" },
  });
}
