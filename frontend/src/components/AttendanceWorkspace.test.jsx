import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AttendanceWorkspace from "./AttendanceWorkspace.jsx";
import { apiRequest } from "../api.js";

vi.mock("../api.js", () => ({
  apiRequest: vi.fn(),
}));

const attendanceRecords = [{
  id: "attendance-1",
  date: "2026-03-04T00:00:00.000Z",
  checkIn: null,
  checkOut: null,
  hoursWorked: 8,
  status: "PRESENT",
}];

describe("AttendanceWorkspace", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiRequest.mockResolvedValue({ data: attendanceRecords });
  });

  afterEach(cleanup);

  it("loads records for the selected month and year", async () => {
    render(<AttendanceWorkspace />);
    expect(await screen.findByText("PRESENT")).toBeTruthy();

    const month = screen.getByLabelText("Month");
    const year = screen.getByLabelText("Year");
    fireEvent.change(month, { target: { value: "3" } });
    fireEvent.change(year, { target: { value: "2026" } });

    await waitFor(() => {
      expect(apiRequest).toHaveBeenLastCalledWith(
        "/api/v1/attendance/my?month=3&year=2026",
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      );
    });
  });

  it("shows load errors and retries", async () => {
    let failFirstRequest = true;
    apiRequest.mockImplementation(() => {
      if (failFirstRequest) {
        failFirstRequest = false;
        return Promise.reject(new Error("Attendance API unavailable"));
      }
      return Promise.resolve({ data: attendanceRecords });
    });
    render(<AttendanceWorkspace />);

    expect((await screen.findByRole("alert")).textContent).toContain("Attendance API unavailable");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(screen.getByText("PRESENT")).toBeTruthy();
  });
});
