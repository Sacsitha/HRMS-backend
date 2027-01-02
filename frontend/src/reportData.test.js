import { describe, expect, it } from "vitest";
import { formatReportValue } from "./reportData";

describe("formatReportValue", () => {
  it("formats currency, percentages, and numbers for report output", () => {
    expect(formatReportValue(1234567, "currency")).toBe("LKR 1,234,567");
    expect(formatReportValue(12.5, "percent")).toBe("12.5%");
    expect(formatReportValue(1234567)).toBe("1,234,567");
  });

  it("preserves text and renders nullish values as empty strings", () => {
    expect(formatReportValue("Pending")).toBe("Pending");
    expect(formatReportValue(null)).toBe("");
    expect(formatReportValue(undefined)).toBe("");
  });
});
