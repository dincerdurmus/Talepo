import NextAuth from "next-auth";
import { isLocalRequestPreview } from "@/server/request/local-preview";

async function handler(request: Request, context: { params: Promise<{ nextauth: string[] }> }) {
  if (isLocalRequestPreview()) {
    const { nextauth } = await context.params;
    if (request.method === "GET" && nextauth.join("/") === "session") return Response.json({});
    return Response.json({ error: "Yerel taslak denemesinde hesap işlemleri kapalı." }, { status: 503 });
  }
  const { authOptions } = await import("@/auth");
  return NextAuth(authOptions)(request, context);
}

export { handler as GET, handler as POST };
