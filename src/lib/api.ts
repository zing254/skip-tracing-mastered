import { NextRequest, NextResponse } from "next/server";
import { ZodError, type ZodSchema } from "zod";
import { dbReady } from "@/db";
import { ApiAuthError } from "./auth";

export interface ApiErrorShape {
  error: string;
  code?: string;
  details?: unknown;
  requestId?: string;
}

export function jsonError(
  status: number,
  message: string,
  extra?: Partial<ApiErrorShape>
): NextResponse<ApiErrorShape> {
  return NextResponse.json(
    { error: message, ...extra },
    { status, headers: { "content-type": "application/json" } }
  );
}

/** Parse + validate a JSON body against a zod schema; throws ZodError. */
export async function parseJson<T>(req: NextRequest, schema: ZodSchema<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new ApiRequestError(400, "Request body must be valid JSON");
  }
  return schema.parse(raw);
}

export class ApiRequestError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

type Handler<C = unknown> = (
  req: NextRequest,
  ctx: C
) => Promise<Response | NextResponse>;

/**
 * Standard wrapper for every API route:
 *   1. waits for the (possibly embedded) database to be ready
 *   2. normalises Zod / auth / unknown errors into JSON error responses
 *   3. attaches an x-request-id header for tracing
 */
export function withApi<C = unknown>(handler: Handler<C>): Handler<C> {
  return async (req, ctx) => {
    const requestId = crypto.randomUUID();
    try {
      await dbReady();
      const res = await handler(req, ctx);
      res.headers.set("x-request-id", requestId);
      return res;
    } catch (err) {
      if (err instanceof ApiAuthError) {
        return jsonError(err.status, err.message, { requestId });
      }
      if (err instanceof ApiRequestError) {
        return jsonError(err.status, err.message, { requestId });
      }
      if (err instanceof ZodError) {
        return jsonError(422, "Validation failed", {
          code: "VALIDATION",
          details: err.issues.map((i) => ({
            path: i.path.join("."),
            message: i.message,
          })),
          requestId,
        });
      }
      console.error(`[api][${requestId}] Unhandled error:`, err);
      const message =
        err instanceof Error && err.message.includes("Database")
          ? err.message
          : "Internal server error";
      return jsonError(500, message, { requestId });
    }
  };
}

/** Client IP extraction that respects reverse proxies (docker/nginx). */
export function clientIp(req: NextRequest): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0]!.trim();
  return req.headers.get("x-real-ip") ?? "127.0.0.1";
}
