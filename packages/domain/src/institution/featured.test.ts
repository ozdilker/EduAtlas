import { describe, expect, it } from "vitest";
import { pickFeatured } from "./featured";

const candidate = (id: string, districtId = "d1", primaryType = "school", verified = true) => ({
  id,
  districtId,
  primaryType,
  verified,
});

const ids = (items: readonly { id: string }[]) => items.map((item) => item.id).sort();

describe("pickFeatured", () => {
  it("returns nothing when there are no candidates", () => {
    expect(pickFeatured([], {})).toEqual([]);
  });

  it("returns every match when there are three or fewer", () => {
    expect(ids(pickFeatured([candidate("a"), candidate("b")], {}))).toEqual(["a", "b"]);
  });

  it("keeps only the selected district and type", () => {
    const list = [candidate("a"), candidate("b", "d2"), candidate("c", "d1", "kindergarten")];
    expect(ids(pickFeatured(list, { districtId: "d1", primaryType: "school" }))).toEqual(["a"]);
  });

  it("keeps only verified institutions when asked", () => {
    const list = [candidate("a"), candidate("b", "d1", "school", false)];
    expect(ids(pickFeatured(list, { verifiedOnly: true }))).toEqual(["a"]);
  });

  it("returns at most three, chosen by the random source", () => {
    const list = ["a", "b", "c", "d", "e"].map((id) => candidate(id));
    expect(ids(pickFeatured(list, {}, () => 0))).toEqual(["b", "c", "d"]);
    expect(ids(pickFeatured(list, {}, () => 0.999))).toEqual(["a", "b", "c"]);
    expect(list.map((item) => item.id)).toEqual(["a", "b", "c", "d", "e"]);
  });
});
