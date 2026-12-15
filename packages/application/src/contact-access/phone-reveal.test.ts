import { describe, expect, it } from "vitest";
import {
  createInMemoryPhoneRevealRepository,
  PHONE_REVEAL_DAILY_LIMIT_PER_VISITOR,
  phoneRevealDayKey,
  revealInstitutionPhone,
  summarizePhoneReveals,
} from "./phone-reveal";

const now = new Date("2026-12-15T09:00:00.000Z");

describe("revealInstitutionPhone", () => {
  it("returns the phone and counts the first reveal once per visitor per day", async () => {
    const repo = createInMemoryPhoneRevealRepository();
    const deps = { phoneRevealRepository: repo };
    const input = { institutionId: "inst_1", phone: "0212 000 00 00", visitorKey: "1.1.1.1", now };
    expect(await revealInstitutionPhone(input, deps)).toEqual({
      status: "ok",
      phone: "0212 000 00 00",
    });
    await revealInstitutionPhone(input, deps);
    expect(await repo.listByInstitution("inst_1", 50)).toHaveLength(1);
  });

  it("does not reveal when the institution has no phone", async () => {
    const repo = createInMemoryPhoneRevealRepository();
    const result = await revealInstitutionPhone(
      { institutionId: "inst_1", phone: " ", visitorKey: "1.1.1.1", now },
      { phoneRevealRepository: repo },
    );
    expect(result).toEqual({ status: "unavailable" });
    expect(await repo.listByInstitution("inst_1", 50)).toHaveLength(0);
  });

  it("blocks a visitor who reveals too many numbers in one day", async () => {
    const repo = createInMemoryPhoneRevealRepository();
    const deps = { phoneRevealRepository: repo };
    for (let i = 0; i < PHONE_REVEAL_DAILY_LIMIT_PER_VISITOR; i += 1) {
      await revealInstitutionPhone(
        { institutionId: `inst_${i}`, phone: "0212", visitorKey: "9.9.9.9", now },
        deps,
      );
    }
    const blocked = await revealInstitutionPhone(
      { institutionId: "inst_extra", phone: "0212", visitorKey: "9.9.9.9", now },
      deps,
    );
    expect(blocked).toEqual({ status: "rate_limited" });
  });

  it("still reveals when recording fails", async () => {
    const result = await revealInstitutionPhone(
      { institutionId: "inst_1", phone: "0212", visitorKey: "1.1.1.1", now },
      {
        phoneRevealRepository: {
          record: async () => {
            throw new Error("quota");
          },
          listByInstitution: async () => [],
        },
      },
    );
    expect(result).toEqual({ status: "ok", phone: "0212" });
  });
});

describe("summarizePhoneReveals", () => {
  it("counts today, 7 and 30 days and lists newest first", () => {
    const events = [
      { institutionId: "i", createdAt: "2026-12-15T08:00:00.000Z" },
      { institutionId: "i", createdAt: "2026-12-12T08:00:00.000Z" },
      { institutionId: "i", createdAt: "2026-11-20T08:00:00.000Z" },
      { institutionId: "i", createdAt: "2026-10-01T08:00:00.000Z" },
    ];
    const summary = summarizePhoneReveals(events, now);
    expect(summary).toMatchObject({ today: 1, last7Days: 2, last30Days: 3 });
    expect(summary.recent[0]).toBe("2026-12-15T08:00:00.000Z");
  });

  it("uses Türkiye time for the day key", () => {
    expect(phoneRevealDayKey(new Date("2026-12-15T22:00:00.000Z"))).toBe("2026-12-16");
  });
});
