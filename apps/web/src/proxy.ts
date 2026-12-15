import { NextResponse, type NextRequest } from "next/server";

import { PANEL_PATH_HEADER, panelReturnPath } from "@/lib/auth/return-path";

// Layouts do not receive the current pathname. Always replace any client-supplied hint.
export function proxy(request: NextRequest) {
  const requestHeaders = new Headers(request.headers);
  const { pathname, search } = request.nextUrl;
  requestHeaders.set(PANEL_PATH_HEADER, panelReturnPath(pathname + search));
  return NextResponse.next({ request: { headers: requestHeaders } });
}

export const config = { matcher: "/panel/:path*" };
