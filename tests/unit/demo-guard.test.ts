import { afterEach, describe, expect, it, vi } from "vitest";

describe("demo mode", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });
  it("is off in production even with ADMIN_DEMO=1", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("ADMIN_DEMO", "1");
    const { DEMO } = await import("@/lib/admin/demo");
    expect(DEMO).toBe(false);
  });
  it("is off on Netlify", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("ADMIN_DEMO", "1");
    vi.stubEnv("NETLIFY", "true");
    const { DEMO } = await import("@/lib/admin/demo");
    expect(DEMO).toBe(false);
  });
  it("fixtures refuse to load in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    await expect(import("@/lib/admin/fixtures")).rejects.toThrow();
  });
});
