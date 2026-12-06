import { beforeEach, describe, expect, it, vi } from "vitest";

const verifyNotification = vi.fn();
const applyNotification = vi.fn();
const recordNotificationFailure = vi.fn();

vi.mock("@/lib/server/apple/notifications", () => ({ verifyNotification: (...a: unknown[]) => verifyNotification(...a) }));
vi.mock("@/lib/server/apple/sync", () => ({
  applyNotification: (...a: unknown[]) => applyNotification(...a),
  recordNotificationFailure: (...a: unknown[]) => recordNotificationFailure(...a),
}));

const { POST } = await import("@/app/api/apple/notifications/route");
const { VerifyError } = await import("@/lib/server/apple/verifier");

const normalized = { notification_uuid: "u1", type: "DID_RENEW", subtype: null, environment: "Production", signed_at_ms: 1, state: "active", tx: {}, renewal: null };
const post = (body: string, headers: Record<string, string> = {}) =>
  POST(new Request("https://x/api/apple/notifications", { method: "POST", body, headers }));

describe("POST /api/apple/notifications", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("413 when oversize", async () => {
    expect((await post("{}", { "content-length": String(300 * 1024) })).status).toBe(413);
  });
  it("400 on bad JSON", async () => {
    expect((await post("nope")).status).toBe(400);
    expect((await post(JSON.stringify({ other: 1 }))).status).toBe(400);
  });
  it("400 and nothing stored on a bad signature", async () => {
    verifyNotification.mockRejectedValue(new VerifyError("bad"));
    expect((await post(JSON.stringify({ signedPayload: "x.y.z" }))).status).toBe(400);
    expect(applyNotification).not.toHaveBeenCalled();
    expect(recordNotificationFailure).not.toHaveBeenCalled();
  });
  it("200 for duplicates", async () => {
    verifyNotification.mockResolvedValue({ normalized });
    applyNotification.mockResolvedValue("duplicate");
    expect((await post(JSON.stringify({ signedPayload: "x.y.z" }))).status).toBe(200);
  });
  it("500 and a failure record when the database fails", async () => {
    verifyNotification.mockResolvedValue({ normalized });
    applyNotification.mockRejectedValue(new Error("db down"));
    recordNotificationFailure.mockResolvedValue(undefined);
    expect((await post(JSON.stringify({ signedPayload: "x.y.z" }))).status).toBe(500);
    expect(recordNotificationFailure).toHaveBeenCalledWith(normalized, "db down");
  });
  it("ignores Sandbox when disabled", async () => {
    vi.stubEnv("APPLE_NOTIFICATIONS_ACCEPT_SANDBOX", "0");
    verifyNotification.mockResolvedValue({ normalized: { ...normalized, environment: "Sandbox" } });
    expect((await post(JSON.stringify({ signedPayload: "x.y.z" }))).status).toBe(200);
    expect(applyNotification).not.toHaveBeenCalled();
    vi.unstubAllEnvs();
  });
});
