import { hasAppOrigin } from "@/server/auth/app-origin";
import { allowMairaSimulation, simulateMairaPurchase } from "@/server/billing/maira-pack";
import { assertUserCanAct } from "@/server/auth/assert-user-can-act";
import { AuthenticationError, requireUser } from "@/server/auth/require-user";
import { mairaBalance } from "@/server/ai/maira-credits";

export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const user = await requireUser();
    return Response.json({ ...await mairaBalance(user.id), simulation: allowMairaSimulation() }, { headers });
  } catch (error) {
    return Response.json({ message: "Maira bakiyeniz okunamadı." }, {
      headers, status: error instanceof AuthenticationError ? 401 : 503,
    });
  }
}

export async function POST(request: Request) {
  if (!allowMairaSimulation() || !hasAppOrigin(request) ||
      request.headers.get("content-type") !== "application/json") return new Response(null, { status: 403 });
  try {
    const user = await requireUser();
    await assertUserCanAct(user.id);
    const body = await request.json();
    if (typeof body?.packId !== "string" || typeof body.attempt !== "string") return new Response(null, { status: 400 });
    await simulateMairaPurchase(user.id, body.packId, body.attempt);
    return new Response(null, { status: 204 });
  } catch (error) {
    return new Response(null, { status: error instanceof AuthenticationError ? 401 : 400 });
  }
}
