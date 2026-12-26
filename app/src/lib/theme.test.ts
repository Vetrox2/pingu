import { describe, expect, it } from "vitest";
import { parseThemeMode, resolveTheme } from "./theme";

describe("resolveTheme", () => {
  it("follows the system in system mode", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
  });

  it("forced modes ignore the system", () => {
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
  });
});

describe("parseThemeMode", () => {
  it("falls back to system for unknown values", () => {
    expect(parseThemeMode(null)).toBe("system");
    expect(parseThemeMode("blue")).toBe("system");
    expect(parseThemeMode("dark")).toBe("dark");
  });
});
