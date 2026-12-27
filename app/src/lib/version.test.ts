import { describe, expect, it } from "vitest";
import { isNewer, pickWebBundle } from "./version";

describe("isNewer", () => {
  it("compares numeric parts, not strings", () => {
    expect(isNewer("0.2.10", "0.2.9")).toBe(true);
    expect(isNewer("0.3.0", "0.2.99")).toBe(true);
    expect(isNewer("0.2.1", "0.2.1")).toBe(false);
    expect(isNewer("0.2.0", "0.2.1")).toBe(false);
  });

  it("accepts a leading v", () => {
    expect(isNewer("v1.0.0", "0.9.9")).toBe(true);
  });
});

describe("pickWebBundle", () => {
  const release = (tag: string, assets: string[], extra = {}) => ({
    tag_name: tag,
    draft: false,
    prerelease: false,
    assets: assets.map((name) => ({ name, browser_download_url: `https://x/${tag}/${name}`, digest: `sha256:ABC${name.length}` })),
    ...extra,
  });

  it("takes the newest release that has a web bundle zip", () => {
    const r = pickWebBundle([
      release("v0.2.3", ["pingu-0.2.3.apk"]),
      release("v0.2.2", ["pingu-web-0.2.2.zip"]),
    ]);
    expect(r).toEqual({ version: "0.2.2", url: "https://x/v0.2.2/pingu-web-0.2.2.zip", checksum: "abc19" });
  });

  it("skips a bundle without a SHA-256 digest (the updater refuses to download without a checksum)", () => {
    const noDigest = { tag_name: "v0.2.6", draft: false, assets: [{ name: "pingu-web-0.2.6.zip", browser_download_url: "u" }] };
    const r = pickWebBundle([noDigest, release("v0.2.5", ["pingu-web-0.2.5.zip"])]);
    expect(r?.version).toBe("0.2.5");
  });

  it("skips drafts", () => {
    expect(pickWebBundle([release("v0.2.5", ["pingu-web-0.2.5.zip"], { draft: true })])).toBeNull();
  });
});
