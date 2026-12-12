/**
 * API helpers: JSON responses, auth wrapper for route handlers, typed errors.
 * Route context matches Next 15's generated RouteContext ({ params: Promise<...> }).
 */
import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, type Role, type SessionUser } from "@/lib/auth";

export function ok<T>(data: T, status = 200): NextResponse {
  return NextResponse.json(data as unknown as Record<string, unknown>, { status });
}

export function err(message: string, status = 400, code?: string): NextResponse {
  return NextResponse.json({ error: message, code: code ?? null }, { status });
}

export async function readJson<T = Record<string, unknown>>(req: NextRequest): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    return {} as T;
  }
}

type Handler<C> = (req: NextRequest, ctx: C & { user: SessionUser }) => Promise<NextResponse>;

type RouteCtx<P = unknown> = { params: Promise<P> };

/** Wrap a route handler so it only runs for authenticated users with allowed roles. */
export function withAuth<C extends RouteCtx = RouteCtx>(handler: Handler<C>, roles?: Role[]) {
  return async (req: NextRequest, ctx: RouteCtx): Promise<NextResponse> => {
    try {
      const user = await getSessionUser();
      if (!user) return err("Authentication required", 401, "unauthenticated");
      if (roles && roles.length > 0 && !roles.includes(user.role)) {
        return err("Insufficient permissions", 403, "forbidden");
      }
      return await handler(req, { ...(ctx as C), user });
    } catch (e) {
      console.error("[api] handler error:", e instanceof Error ? e.message : e);
      return err("Internal server error", 500, "internal");
    }
  };
}

/** Wrap a public route handler with a generic error boundary. */
export function withPublic<C extends RouteCtx = RouteCtx>(handler: (req: NextRequest, ctx: C) => Promise<NextResponse>) {
  return async (req: NextRequest, ctx: RouteCtx): Promise<NextResponse> => {
    try {
      return await handler(req, ctx as C);
    } catch (e) {
      console.error("[api] public handler error:", e instanceof Error ? e.message : e);
      return err("Internal server error", 500, "internal");
    }
  };
}
