import { NextResponse, type NextRequest } from "next/server";

function checkBasic(req: NextRequest, user: string, pass: string) {
  const auth = req.headers.get("authorization");
  if (!auth?.startsWith("Basic ")) return false;
  const decoded = atob(auth.slice(6));
  const i = decoded.indexOf(":");
  return decoded.slice(0, i) === user && decoded.slice(i + 1) === pass;
}

const challenge = (realm: string) =>
  new NextResponse("Login required", { status: 401, headers: { "WWW-Authenticate": `Basic realm="${realm}"` } });

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Admin panel: always password-protected.
  if (pathname.startsWith("/admin") || pathname.startsWith("/api/admin")) {
    const pass = process.env.ADMIN_PASSWORD;
    if (!pass) return new NextResponse("Set ADMIN_PASSWORD to enable the admin panel.", { status: 503 });
    return checkBasic(req, process.env.ADMIN_USER || "admin", pass) ? NextResponse.next() : challenge("ocr-studio-admin");
  }

  // Public app: optional password locally, required in production so strangers can't spend credits.
  const pass = process.env.APP_PASSWORD;
  if (!pass) {
    if (process.env.NODE_ENV === "production")
      return new NextResponse("Set APP_PASSWORD in your environment variables to enable this app.", { status: 503 });
    return NextResponse.next();
  }
  return checkBasic(req, process.env.APP_USER || "admin", pass) ? NextResponse.next() : challenge("ocr-studio");
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|pdf.worker.min.mjs).*)"],
};
