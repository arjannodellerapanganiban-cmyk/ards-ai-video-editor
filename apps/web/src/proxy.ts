import { NextResponse, type NextRequest } from "next/server";

/**
 * Sends signed-out visitors to the login page. This only checks that a
 * session cookie exists; the API verifies its signature on every request.
 */
export function proxy(req: NextRequest) {
  if (!req.cookies.has("ards_session")) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(req.nextUrl.pathname)}`;
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  // Pages only: never API calls or uploads (keeps request bodies streaming).
  matcher: ["/", "/clients/:path*", "/projects/:path*", "/assets/:path*"],
};
