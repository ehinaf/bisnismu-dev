import { daysBetween, periodWindows } from "./dashboard-period";

const TZ = "Asia/Jakarta";
const iso = (d: Date) => d.toISOString();

describe("periodWindows", () => {
  // 03.30 UTC = 10.30 WIB, 1 Des 2026.
  const now = new Date("2026-12-01T03:30:00.000Z");

  it("hari ini dibandingkan sampai jam yang sama kemarin dan minggu lalu", () => {
    const { current, comparisons } = periodWindows("today", now, TZ);
    expect([iso(current.start), iso(current.until)]).toEqual(["2026-11-30T17:00:00.000Z", "2026-12-01T17:00:00.000Z"]);
    expect(comparisons.map((c) => [c.key, c.from, iso(c.until)])).toEqual([
      ["yesterday", "2026-11-30", "2026-11-30T03:30:00.000Z"],
      ["last_week", "2026-11-24", "2026-11-24T03:30:00.000Z"],
    ]);
  });

  it("7 hari termasuk hari ini, dibandingkan 7 hari sebelumnya", () => {
    const { current, comparisons } = periodWindows("week", now, TZ);
    expect([current.from, current.to]).toEqual(["2026-11-25", "2026-12-01"]);
    expect([comparisons[0].from, comparisons[0].to]).toEqual(["2026-11-18", "2026-11-24"]);
  });

  it("bulan ini dibandingkan tanggal yang sama bulan lalu", () => {
    const { current, comparisons } = periodWindows("month", new Date("2026-12-15T03:00:00Z"), TZ);
    expect(current.from).toBe("2026-12-01");
    expect([comparisons[0].from, comparisons[0].to]).toEqual(["2026-11-01", "2026-11-15"]);
  });

  it("tanggal yang tidak ada di bulan lalu → bulan lalu penuh", () => {
    const { comparisons } = periodWindows("month", new Date("2027-03-31T03:00:00Z"), TZ);
    expect([comparisons[0].from, comparisons[0].to, iso(comparisons[0].until)]).toEqual([
      "2027-02-01",
      "2027-02-28",
      "2027-02-28T17:00:00.000Z",
    ]);
  });

  it("daysBetween inklusif", () => {
    expect(daysBetween("2026-11-29", "2026-12-01")).toEqual(["2026-11-29", "2026-11-30", "2026-12-01"]);
  });
});
