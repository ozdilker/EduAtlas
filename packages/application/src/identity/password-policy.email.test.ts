import { describe, expect, it } from "vitest";
import { isValidEmailFormat } from "./password-policy";

describe("isValidEmailFormat", () => {
  it("accepts ordinary ASCII addresses", () => {
    expect(isValidEmailFormat("balikesir@americantime.com.tr")).toBe(true);
    expect(isValidEmailFormat("ad.soyad+etiket@ornek.org")).toBe(true);
  });

  it("rejects non-ASCII characters before the @", () => {
    expect(isValidEmailFormat("balıkesir@americantime.com.tr")).toBe(false);
    expect(isValidEmailFormat("şükrü@ornek.com")).toBe(false);
  });

  it("rejects malformed addresses", () => {
    expect(isValidEmailFormat("not-an-email")).toBe(false);
    expect(isValidEmailFormat("a b@ornek.com")).toBe(false);
  });
});
