import { NextRequest, NextResponse } from "next/server";
import { withApi } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { getProvidersConfig } from "@/lib/tracing/providers";

export const dynamic = "force-dynamic";

/** GET /api/settings/providers — provider waterfall configuration & mode. */
export const GET = withApi(async (_req: NextRequest) => {
  await requireUser();
  return NextResponse.json(getProvidersConfig());
});
