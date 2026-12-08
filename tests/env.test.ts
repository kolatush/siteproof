import { describe, expect, it } from "vitest";
import { appEnv, envBanner, indexable } from "@/lib/env";

describe("app environment", () => {
  it("uses APP_ENV when set", () => {
    expect(appEnv({ APP_ENV: "sandbox", VERCEL_ENV: "production" })).toBe("sandbox");
    expect(appEnv({ APP_ENV: " Dev " })).toBe("dev");
  });
  it("falls back to Vercel's environment", () => {
    expect(appEnv({ VERCEL_ENV: "production" })).toBe("production");
    expect(appEnv({ VERCEL_ENV: "preview" })).toBe("dev");
    expect(appEnv({})).toBe("local");
  });
  it("labels and hides only the non-live sites", () => {
    expect(envBanner("production")).toBeNull();
    expect(envBanner("dev")).toMatch(/Dev/);
    expect(envBanner("sandbox")).toMatch(/Sandbox/);
    expect(indexable("production")).toBe(true);
    expect(indexable("dev")).toBe(false);
    expect(indexable("sandbox")).toBe(false);
  });
});
