import { NextResponse } from "next/server";
import { isAdminAuthEnabled, isAdminSession } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    authEnabled: isAdminAuthEnabled(),
    isAdmin: await isAdminSession(),
  });
}
