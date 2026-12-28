import { describe, expect, it } from "vitest";
import { daysUntil, formatBytes, formatLongDate } from "./types";

describe("date and size helpers", () => {
  it("counts whole days to a due date, negative when overdue", () => {
    expect(daysUntil("2027-01-04", "2027-01-04")).toBe(0);
    expect(daysUntil("2027-01-05", "2027-01-04")).toBe(1);
    expect(daysUntil("2027-01-01", "2027-01-04")).toBe(-3);
    // Across the March daylight-saving change in Spain.
    expect(daysUntil("2027-04-01", "2027-03-25")).toBe(7);
  });

  it("writes long Spanish dates without shifting the day", () => {
    expect(formatLongDate("2027-01-04")).toBe("lunes, 4 de enero de 2027");
    expect(formatLongDate("2027-12-31")).toBe("viernes, 31 de diciembre de 2027");
  });

  it("formats file sizes", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2 KB");
    expect(formatBytes(5 * 1024 * 1024 + 300_000)).toBe("5,3 MB");
  });
});
