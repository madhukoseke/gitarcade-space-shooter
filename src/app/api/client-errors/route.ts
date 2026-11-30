import { z } from "zod";
import { type NextRequest } from "next/server";
import { clientKey, createRateLimiter } from "@/lib/github/rateLimit";
import { readBody } from "@/lib/server/body";
import { browserFamily, logEvent } from "@/lib/server/log";

/**
 * POST /api/client-errors: crash reports from the browser (error boundaries
 * and the 3D canvas), written to the server log as one JSON line each. No
 * third-party service; nothing is stored beyond the host's logs.
 */

const limiter = createRateLimiter(10, 60_000);
const MAX_BYTES = 4096;

const reportSchema = z.object({
  kind: z.enum(["page", "root", "canvas"]),
  name: z.string().max(80),
  message: z.string().max(500),
  digest: z.string().max(100).optional(),
  path: z.string().max(200),
});

const empty = (status: number) => new Response(null, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: NextRequest) {
  if (!limiter.check(clientKey(request.headers)).allowed) return empty(429);
  const text = await readBody(request, MAX_BYTES);
  if (text === null) return empty(413);
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return empty(400);
  }
  const parsed = reportSchema.safeParse(raw);
  if (!parsed.success) return empty(400);
  const { kind, name, message, digest, path } = parsed.data;
  logEvent("client_error", { kind, name, message, digest, path: path.split("?")[0], browser: browserFamily(request.headers.get("user-agent")) }, "error");
  return empty(204);
}
