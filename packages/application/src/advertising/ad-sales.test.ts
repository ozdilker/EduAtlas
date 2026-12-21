import { createHmac } from "node:crypto";
import { selectCampaign } from "@eduatlas/domain";
import { describe, expect, it } from "vitest";
import {
  findFullAdSlot,
  handleAdPaytrNotification,
  reviewAdApplication,
  startAdCheckout,
  submitAdApplication,
} from "./ad-sales";
import { createInMemoryAdRepository } from "./in-memory-ad-repository";
import { createInMemoryAdSalesRepository } from "./in-memory-ad-sales-repository";

const now = new Date("2026-12-22T10:00:00.000Z");
const blob = "https://abc.public.blob.vercel-storage.com/ads/inst_1";

function setup() {
  const ads = createInMemoryAdRepository();
  const sales = createInMemoryAdSalesRepository(ads);
  const paytr = { getIframeToken: async () => "token" };
  return { ads, sales, paytr };
}

const input = {
  id: "app1",
  institutionId: "inst_1",
  institutionName: "Deneme Koleji",
  ownerEmail: "a@example.com",
  cityId: "istanbul",
  category: "private-school",
  packageCode: "standart",
  imageDesktop: `${blob}/a.png`,
  imageSquare: `${blob}/b.png`,
  alt: "Deneme Koleji kayıtları",
  targetUrl: "https://example.com",
};

const checkout = {
  applicationId: "app1",
  institutionId: "inst_1",
  merchantOid: "ADtest1",
  email: "a@example.com",
  userName: "Ad",
  userPhone: "05000000000",
  userAddress: "Türkiye",
  userIp: "127.0.0.1",
  merchantOkUrl: "https://example.com/ok",
  merchantFailUrl: "https://example.com/fail",
};

function notification(merchantOid: string, totalAmount: string, status = "success") {
  const merchantSalt = "salt";
  const merchantKey = "key";
  const hash = createHmac("sha256", merchantKey)
    .update(merchantOid + merchantSalt + status + totalAmount)
    .digest("base64");
  return { merchantOid, totalAmount, status, hash, merchantSalt, merchantKey };
}

describe("ad sales", () => {
  it("narrows targeting by package and requires the sidebar image", async () => {
    const { sales } = setup();
    await expect(
      submitAdApplication({ ...input, imageSquare: undefined }, { sales, now }),
    ).rejects.toThrow("300×250");
    const application = await submitAdApplication(input, { sales, now });
    expect(application.cityId).toBe("istanbul");
    expect(application.category).toBeUndefined();
    await expect(submitAdApplication({ ...input, id: "app2" }, { sales, now })).rejects.toThrow(
      "Onay bekleyen",
    );
  });

  it("rejects images outside our storage and non-https targets", async () => {
    const { sales } = setup();
    await expect(
      submitAdApplication({ ...input, imageDesktop: "https://evil.test/a.png" }, { sales, now }),
    ).rejects.toThrow();
    await expect(
      submitAdApplication({ ...input, targetUrl: "javascript:alert(1)" }, { sales, now }),
    ).rejects.toThrow("https://");
  });

  it("takes payment only for approved requests of the same institution", async () => {
    const { ads, sales, paytr } = setup();
    await submitAdApplication(input, { sales, now });
    const deps = { sales, ads, paytr, now };
    await expect(startAdCheckout(checkout, deps)).rejects.toThrow("ödemeye açık değil");
    await reviewAdApplication({ id: "app1", approve: true }, { sales });
    await expect(startAdCheckout({ ...checkout, institutionId: "inst_2" }, deps)).rejects.toThrow(
      "bulunamadı",
    );
    await expect(startAdCheckout(checkout, deps)).resolves.toMatchObject({ iframeToken: "token" });
  });

  it("activates once for 30 days and rejects wrong amount or hash", async () => {
    const { ads, sales, paytr } = setup();
    await submitAdApplication(input, { sales, now });
    await reviewAdApplication({ id: "app1", approve: true }, { sales });
    await startAdCheckout(checkout, { sales, ads, paytr, now });
    const deps = { sales, now };

    expect(
      await handleAdPaytrNotification({ ...notification("ADtest1", "168000"), hash: "x" }, deps),
    ).toEqual({ kind: "bad_hash" });
    expect(await handleAdPaytrNotification(notification("ADtest1", "100"), deps)).toEqual({
      kind: "amount_mismatch",
    });
    expect(await ads.listAll()).toHaveLength(0);

    expect(await handleAdPaytrNotification(notification("ADtest1", "168000"), deps)).toEqual({
      kind: "ok",
    });
    expect(await handleAdPaytrNotification(notification("ADtest1", "168000"), deps)).toEqual({
      kind: "ok",
    });
    const campaigns = await ads.listAll();
    expect(campaigns).toHaveLength(1);
    expect(campaigns[0]?.endsAt).toBe("2027-01-21T10:00:00.000Z");
    expect((await sales.getApplication("app1"))?.status).toBe("paid");
    expect(
      selectCampaign(campaigns, { slot: "list_inline", cityId: "istanbul", now }),
    ).not.toBeNull();
    expect(selectCampaign(campaigns, { slot: "list_inline", cityId: "ankara", now })).toBeNull();
  });

  it("counts slot room per city, and nationwide for the home page", () => {
    const istanbul = { slots: ["list_inline"] as const, cityId: "istanbul" };
    const four = [istanbul, istanbul, istanbul, istanbul];
    expect(findFullAdSlot(four, istanbul)).toBe("list_inline");
    expect(findFullAdSlot(four, { slots: ["list_inline"], cityId: "ankara" })).toBeNull();
    expect(findFullAdSlot(four, { slots: ["list_inline"] })).toBe("list_inline");
    const home = { slots: ["home"] as const };
    expect(findFullAdSlot([home, home, home], home)).toBe("home");
  });
});
