import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "@/lib/settings-schema";

let settings = structuredClone(DEFAULT_SETTINGS);
vi.mock("@/lib/server/settings", async () => ({
  getSettings: async () => settings,
  compareVersions: (await import("@/lib/versions")).compareVersions,
  invalidateSettings: () => {},
}));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), connection: async () => {} }));

const { GET: bootstrap } = await import("@/app/api/app/v1/bootstrap/route");
const { requirePro, entitlementResponse } = await import("@/lib/server/entitlement");

describe("app API", () => {
  beforeEach(() => {
    settings = structuredClone(DEFAULT_SETTINGS);
  });
  it("bootstrap without a bearer is 401 with a Hebrew message and a code", async () => {
    const res = await bootstrap(new Request("https://x/api/app/v1/bootstrap"));
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.code).toBe("unauthenticated");
    expect(body.error).toMatch(/[֐-׿]/);
    expect(res.headers.get("cache-control")).toContain("no-store");
  });
});

describe("AI entitlement", () => {
  beforeEach(() => {
    settings = structuredClone(DEFAULT_SETTINGS);
    vi.unstubAllEnvs();
  });
  const call = async (headers: Record<string, string> = {}) => {
    try {
      await requirePro(new Request("https://x/api/coach", { method: "POST", headers }));
      return null;
    } catch (e) {
      return entitlementResponse(e);
    }
  };
  it("keeps the old 402 shape for shipped builds (no bearer, no JWS)", async () => {
    const res = await call();
    expect(res?.status).toBe(402);
    const body = await res!.json();
    expect(body).toMatchObject({ code: "pro_required", pro_required: true });
    expect(typeof body.error).toBe("string");
  });
  it("503 during maintenance that blocks AI", async () => {
    settings.maintenance = { active: true, message: "בתחזוקה", blocks_app: false, blocks_ai: true };
    const res = await call();
    expect(res?.status).toBe(503);
    expect((await res!.json()).code).toBe("maintenance");
  });
  it("401 account_required when a bearer is required", async () => {
    vi.stubEnv("REQUIRE_APP_ACCOUNT", "1");
    const res = await call();
    expect(res?.status).toBe(401);
    expect((await res!.json()).code).toBe("account_required");
  });
  it("owner key bypasses everything", async () => {
    vi.stubEnv("FITFLOW_OWNER_KEY", "k");
    settings.maintenance = { active: true, message: null, blocks_app: true, blocks_ai: true };
    expect(await call({ "x-fitflow-owner": "k" })).toBeNull();
  });
  it("401 for an unverifiable entitlement", async () => {
    const res = await call({ "x-fitflow-entitlement": "not-a-jws" });
    expect(res?.status).toBe(401);
    expect((await res!.json()).code).toBe("entitlement_unverified");
  });
});
