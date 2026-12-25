import { NextResponse, type NextRequest } from "next/server";

// The dashboard shows one person's apartment search and documents. It is closed unless APARTMENT_PASSWORD is set,
// except on a local dev server. The agent's own routes (/eve/*) check the same credentials
// in agent/channels/eve.ts, with the same realm, so the browser signs in once.
export function proxy(request: NextRequest) {
  const password = process.env.APARTMENT_PASSWORD;
  if (!password) {
    if (process.env.NODE_ENV !== "production") return NextResponse.next();
    return new NextResponse("Set APARTMENT_PASSWORD (and optionally APARTMENT_USER) to open the dashboard.", { status: 503 });
  }
  const header = request.headers.get("authorization") ?? "";
  if (header.startsWith("Basic ")) {
    const [user, ...rest] = atob(header.slice(6)).split(":");
    if (user === (process.env.APARTMENT_USER ?? "me") && rest.join(":") === password) return NextResponse.next();
  }
  return new NextResponse("Authentication required.", { status: 401, headers: { "WWW-Authenticate": 'Basic realm="apartment-search", charset="UTF-8"' } });
}

export const config = { matcher: ["/((?!eve/|_next/|favicon.ico).*)"] };
