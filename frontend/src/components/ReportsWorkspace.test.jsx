import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ReportsWorkspace from "./ReportsWorkspace.jsx";
import { apiRequest } from "../api.js";

vi.mock("../api.js", () => ({
  apiRequest: vi.fn(),
}));

const report = {
  id: "report-1",
  name: "Leave Report",
  period: "February 2026",
  generatedBy: "Test User",
  generatedAt: "2026-03-01T00:00:00.000Z",
  dataSource: "Test API",
  summary: [{ label: "Total requests", value: 1 }],
  columns: [{ key: "status", label: "Status" }],
  rows: [{ status: "PENDING" }],
};

function selectReportPeriod(month = "2") {
  fireEvent.change(screen.getByLabelText("Select Month"), { target: { value: month } });
  fireEvent.change(screen.getByLabelText("Select Year"), {
    target: { value: String(new Date().getFullYear()) },
  });
}

describe("ReportsWorkspace", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(cleanup);

  it("generates a leave report from the selected period", async () => {
    const onGenerate = vi.fn();
    const year = new Date().getFullYear();
    const lastDay = new Date(year, 2, 0).getDate();
    apiRequest.mockResolvedValue({
      data: {
        leaveRequests: [{
          id: "leave-1",
          leaveTypeId: "annual",
          startDate: `${year}-02-02T00:00:00.000Z`,
          endDate: `${year}-02-03T00:00:00.000Z`,
          totalDays: 2,
          status: "PENDING",
        }],
        total: 1,
        byStatus: { PENDING: 1, APPROVED: 0, REJECTED: 0 },
      },
    });
    render(<ReportsWorkspace reports={[]} onGenerate={onGenerate} />);
    selectReportPeriod();

    const leaveReport = screen.getByRole("heading", { name: "Leave Report" }).closest("article");
    fireEvent.click(within(leaveReport).getByRole("button", { name: "Generate" }));

    await waitFor(() => expect(onGenerate).toHaveBeenCalledOnce());
    expect(apiRequest).toHaveBeenCalledWith(
      `/api/v1/reports/leave-requests?page=1&pageSize=100&from=${year}-02-01&to=${year}-02-${lastDay}`,
    );
    expect(onGenerate).toHaveBeenCalledWith(expect.objectContaining({
      name: "Leave Report",
      period: `February ${year}`,
      rows: [expect.objectContaining({ id: "leave-1", status: "PENDING" })],
    }));
  });

  it("keeps unavailable reports disabled and presents API errors", async () => {
    apiRequest.mockRejectedValue(new Error("Reports API unavailable"));
    render(<ReportsWorkspace reports={[]} onGenerate={vi.fn()} />);
    selectReportPeriod();

    const payrollReport = screen.getByRole("heading", { name: "Payroll Report" }).closest("article");
    expect(within(payrollReport).getByRole("button", { name: "Unavailable" }).disabled).toBe(true);

    const headcountReport = screen.getByRole("heading", { name: "Headcount Report" }).closest("article");
    fireEvent.click(within(headcountReport).getByRole("button", { name: "Generate" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Reports API unavailable");
  });

  it("shows and generates the Attendance report through its API", async () => {
    const onGenerate = vi.fn();
    const year = new Date().getFullYear();
    apiRequest.mockResolvedValue({
      data: [{
        employeeId: "E-1",
        date: `${year}-02-03T00:00:00.000Z`,
        checkIn: "09:00",
        checkOut: "17:00",
        hoursWorked: 8,
        status: "PRESENT",
      }],
    });
    render(<ReportsWorkspace reports={[]} onGenerate={onGenerate} />);
    selectReportPeriod();

    const attendanceReport = screen.getByRole("heading", { name: "Attendance Report" }).closest("article");
    fireEvent.click(within(attendanceReport).getByRole("button", { name: "Generate" }));

    await waitFor(() => expect(onGenerate).toHaveBeenCalledOnce());
    expect(apiRequest).toHaveBeenCalledWith(
      `/api/v1/attendance/report?month=2&year=${year}`,
    );
    expect(onGenerate).toHaveBeenCalledWith(expect.objectContaining({
      name: "Attendance Report",
      period: `February ${year}`,
      summary: [{ label: "Attendance records", value: 1 }],
      rows: [expect.objectContaining({
        employeeId: "E-1",
        date: `${year}-02-03`,
        hoursWorked: 8,
      })],
    }));
  });

  it("shows the report API message when Attendance reporting returns 503", async () => {
    const serviceUnavailable = Object.assign(
      new Error("Verified authentication is not configured for Leave and Attendance"),
      { status: 503 },
    );
    apiRequest.mockRejectedValue(serviceUnavailable);
    render(<ReportsWorkspace reports={[]} onGenerate={vi.fn()} />);
    selectReportPeriod();

    const attendanceReport = screen.getByRole("heading", { name: "Attendance Report" }).closest("article");
    fireEvent.click(within(attendanceReport).getByRole("button", { name: "Generate" }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Verified authentication is not configured");
    expect(alert.textContent).toContain("Leave and Attendance");
    expect(apiRequest).toHaveBeenCalledWith(
      `/api/v1/attendance/report?month=2&year=${new Date().getFullYear()}`,
    );
  });

  it("opens a generated report preview and closes it with Escape", () => {
    render(<ReportsWorkspace reports={[report]} onGenerate={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "View Report" }));
    expect(screen.getByRole("dialog", { name: "Leave Report" })).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Leave Report" })).toBeNull();
  });
});
