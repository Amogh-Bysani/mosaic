import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const create = vi.fn();
vi.mock("openai", () => ({
  default: class {
    responses = { create };
  },
}));

const tile = {
  id: "forecast",
  ownerName: "Maya",
  applicationLabel: "Q4 Forecast Model",
  contentType: "spreadsheet",
  x: 0.05,
  y: 0.05,
  width: 0.4,
  height: 0.4,
};

let ip = 0;
function post(body: unknown, headers: Record<string, string> = {}) {
  ip += 1;
  return new Request("http://localhost/api", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": `10.0.0.${ip}`, ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.resetModules();
  create.mockReset();
});
afterEach(() => vi.unstubAllEnvs());

describe("/api/arrange", () => {
  const valid = { instruction: "Focus the forecast", scenario: "business", tiles: [tile] };

  it("rejects malformed and oversized bodies", async () => {
    const { POST } = await import("../arrange/route");
    expect((await POST(post("not json"))).status).toBe(400);
    expect((await POST(post({ ...valid, tiles: [] }))).status).toBe(400);
    expect((await POST(post({ ...valid, instruction: "x".repeat(20_000) }))).status).toBe(400);
  });

  it("returns the deterministic proposal without an API key", async () => {
    vi.stubEnv("OPENAI_API_KEY", "");
    const { POST } = await import("../arrange/route");
    const res = await POST(post(valid));
    expect(res.status).toBe(200);
    expect((await res.json()).source).toBe("fallback");
    expect(create).not.toHaveBeenCalled();
  });

  it("falls back when the model returns invalid JSON", async () => {
    vi.stubEnv("OPENAI_API_KEY", "test");
    create.mockResolvedValue({ output_text: "{nope" });
    const { POST } = await import("../arrange/route");
    const body = await (await POST(post(valid))).json();
    expect(create).toHaveBeenCalledOnce();
    expect(body.source).toBe("fallback");
  });

  it("rate limits repeated requests from one client", async () => {
    vi.stubEnv("OPENAI_API_KEY", "");
    const { POST } = await import("../arrange/route");
    const headers = { "x-forwarded-for": "203.0.113.9" };
    const statuses = [];
    for (let i = 0; i < 21; i++) statuses.push((await POST(post(valid, headers))).status);
    expect(statuses.slice(0, 20).every((s) => s === 200)).toBe(true);
    expect(statuses[20]).toBe(429);
  });
});

describe("/api/zoom-token", () => {
  const valid = { sessionName: "room-1", userIdentity: "amogh" };

  it("returns 503 without credentials", async () => {
    vi.stubEnv("ZOOM_VIDEO_SDK_KEY", "");
    const { POST } = await import("../zoom-token/route");
    expect((await POST(post(valid))).status).toBe(503);
  });

  it("signs a participant token", async () => {
    vi.stubEnv("ZOOM_VIDEO_SDK_KEY", "key");
    vi.stubEnv("ZOOM_VIDEO_SDK_SECRET", "secret");
    const { POST } = await import("../zoom-token/route");
    const res = await POST(post(valid));
    expect(res.status).toBe(200);
    const { token } = await res.json();
    const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
    expect(payload).toMatchObject({ tpc: "room-1", role_type: 0, app_key: "key" });
  });

  it("refuses host tokens in production unless enabled", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("ZOOM_VIDEO_SDK_KEY", "key");
    vi.stubEnv("ZOOM_VIDEO_SDK_SECRET", "secret");
    const { POST } = await import("../zoom-token/route");
    expect((await POST(post({ ...valid, role: 1 }))).status).toBe(403);
    vi.stubEnv("ZOOM_ALLOW_HOST_TOKENS", "true");
    expect((await POST(post({ ...valid, role: 1 }))).status).toBe(200);
  });

  it("rejects unsafe session names", async () => {
    const { POST } = await import("../zoom-token/route");
    expect((await POST(post({ ...valid, sessionName: "../../x" }))).status).toBe(400);
  });
});
