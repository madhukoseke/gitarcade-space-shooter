import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { onRequestError } from "@/instrumentation";
import { clearContributionCache } from "@/lib/github/contributions";
import { browserFamily } from "@/lib/server/log";

type Line = Record<string, unknown>;
const lines = (spy: { mock: { calls: unknown[][] } }): Line[] =>
  spy.mock.calls
    .map((c) => String(c[0]))
    .filter((l) => l.startsWith("{"))
    .map((l) => JSON.parse(l) as Line);

beforeEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("onRequestError", () => {
  it("logs one JSON line without headers or the query string", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const error = Object.assign(new Error("boom"), { digest: "123" });
    await onRequestError(
      error,
      { path: "/play/octocat?debug=1", method: "GET", headers: { cookie: "secret", "x-forwarded-for": "1.2.3.4" } },
      { routerKind: "App Router", routePath: "/play/[username]", routeType: "render", renderSource: "server-rendering", revalidateReason: undefined },
    );
    const [line] = lines(spy);
    expect(line).toMatchObject({ event: "server_error", method: "GET", path: "/play/octocat", route: "/play/[username]", routeType: "render", name: "Error", message: "boom", digest: "123" });
    expect(JSON.stringify(line)).not.toMatch(/secret|1\.2\.3\.4/);
  });
});

describe("POST /api/client-errors", () => {
  const post = async (body: unknown, ip = "10.4.0.1", ua = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1") => {
    const { POST } = await import("@/app/api/client-errors/route");
    return POST(new NextRequest("http://localhost/api/client-errors", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), headers: { "x-forwarded-for": ip, "user-agent": ua } }));
  };
  const report = { kind: "canvas", name: "Error", message: "WebGL context could not be created", path: "/play/octocat?x=1" };

  it("logs a valid report with a coarse browser name", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const response = await post(report);
    expect(response.status).toBe(204);
    const [line] = lines(spy);
    expect(line).toEqual({ event: "client_error", kind: "canvas", name: "Error", message: report.message, path: "/play/octocat", browser: "safari mobile" });
  });

  it("rejects malformed, oversized and excessive reports", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect((await post("{", "10.4.1.1")).status).toBe(400);
    expect((await post({ ...report, kind: "other" }, "10.4.1.1")).status).toBe(400);
    expect((await post({ ...report, message: "x".repeat(5000) }, "10.4.1.1")).status).toBe(413);
    let last = await post(report, "10.4.2.1");
    for (let i = 0; i < 10; i++) last = await post(report, "10.4.2.1");
    expect(last.status).toBe(429);
  });
});

describe("browserFamily", () => {
  it.each([
    ["Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/131.0 Safari/537.36 Edg/131.0", "edge"],
    ["Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0", "firefox"],
    ["Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36", "chrome mobile"],
    ["Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15", "safari"],
    [null, "other"],
  ])("%s → %s", (ua, family) => {
    expect(browserFamily(ua)).toBe(family);
  });
});

describe("contributions API log", () => {
  it("logs status, latency and cache hit or miss per lookup", async () => {
    clearContributionCache();
    vi.stubEnv("GITHUB_TOKEN", "t");
    const days = Array.from({ length: 7 }, (_, d) => ({ date: `2025-11-0${d + 2}`, contributionCount: 0, contributionLevel: "NONE" }));
    const user = { login: "Octocat", name: null, avatarUrl: null, contributionsCollection: { contributionCalendar: { totalContributions: 0, weeks: [{ contributionDays: days }] } } };
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ data: { user } }))));
    const spy = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const { GET } = await import("@/app/api/github/contributions/route");
    const call = () => GET(new NextRequest("http://localhost/api/github/contributions?username=octocat", { headers: { "x-forwarded-for": "10.5.0.1" } }));
    await call();
    await call();
    const logged = lines(spy).filter((l) => l.event === "api");
    expect(logged.map((l) => [l.route, l.username, l.status, l.cache])).toEqual([
      ["contributions", "octocat", 200, "miss"],
      ["contributions", "octocat", 200, "hit"],
    ]);
    expect(typeof logged[0].ms).toBe("number");
    expect(JSON.stringify(logged)).not.toContain('"t"');
  });
});
