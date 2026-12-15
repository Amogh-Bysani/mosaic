import { SignJWT } from "jose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { clientKey, createRateLimiter, readJsonBody } from "@/lib/rateLimit";

const schema = z.object({
  sessionName: z
    .string()
    .min(1)
    .max(200)
    .regex(/^[\w-]+$/, "Session names may only contain letters, digits, _ and -"),
  role: z.union([z.literal(0), z.literal(1)]).default(0),
  userIdentity: z.string().min(1).max(64),
});

const limiter = createRateLimiter({ limit: 10, windowMs: 60_000 });

// Host tokens let the caller run a session on the account's Video SDK quota.
// Until room ownership and auth exist, only issue them outside production or
// when explicitly enabled for a controlled test.
function hostTokensAllowed() {
  return process.env.NODE_ENV !== "production" || process.env.ZOOM_ALLOW_HOST_TOKENS === "true";
}

export async function POST(req: Request) {
  const limited = limiter(clientKey(req));
  if (!limited.ok)
    return NextResponse.json(
      { error: "Too many requests" },
      { status: 429, headers: { "retry-after": String(limited.retryAfterSeconds) } },
    );

  const parsed = schema.safeParse(await readJsonBody(req));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

  if (parsed.data.role === 1 && !hostTokensAllowed())
    return NextResponse.json({ error: "Host tokens are disabled" }, { status: 403 });

  const key = process.env.ZOOM_VIDEO_SDK_KEY;
  const secret = process.env.ZOOM_VIDEO_SDK_SECRET;
  if (!key || !secret)
    return NextResponse.json(
      { error: "Zoom Video SDK credentials are not configured" },
      { status: 503 },
    );

  const now = Math.floor(Date.now() / 1000);
  const token = await new SignJWT({
    app_key: key,
    tpc: parsed.data.sessionName,
    role_type: parsed.data.role,
    user_identity: parsed.data.userIdentity,
    version: 1,
    iat: now - 30,
    exp: now + 7200,
  })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .sign(new TextEncoder().encode(secret));
  return NextResponse.json({ token, sdkKey: key });
}
