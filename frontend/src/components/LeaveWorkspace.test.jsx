import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import LeaveWorkspace from "./LeaveWorkspace.jsx";
import { apiRequest } from "../api.js";

vi.mock("../api.js", () => ({
  apiRequest: vi.fn(),
}));

const leaveTypes = [{ leaveTypeId: "annual", name: "Annual leave" }];
const leaveBalance = [{ leaveType: "Annual leave", remaining: 8, maxDays: 14, used: 6 }];
const leaveRequests = [{
  id: "request-1",
  leaveType: { name: "Annual leave" },
  startDate: "2026-03-10T00:00:00.000Z",
  endDate: "2026-03-10T00:00:00.000Z",
  totalDays: 1,
  status: "PENDING",
}];

function mockLeaveData() {
  apiRequest.mockImplementation((path) => {
    if (path === "/api/v1/leave-types") return Promise.resolve({ data: leaveTypes });
    if (path === "/api/v1/leave/balance") return Promise.resolve({ data: leaveBalance });
    if (path === "/api/v1/leave/my") return Promise.resolve({ data: leaveRequests });
    return Promise.resolve({});
  });
}

describe("LeaveWorkspace", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockLeaveData();
  });

  afterEach(cleanup);

  it("loads balances and requests, then submits a leave request", async () => {
    render(<LeaveWorkspace />);

    expect(await screen.findByRole("option", { name: "Annual leave" })).toBeTruthy();
    expect(await screen.findByText("PENDING")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Leave type"), { target: { value: "annual" } });
    fireEvent.change(screen.getByLabelText("Start date"), { target: { value: "2026-04-02" } });
    fireEvent.change(screen.getByLabelText("End date"), { target: { value: "2026-04-03" } });
    fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "Family event" } });
    fireEvent.click(screen.getByRole("button", { name: "Submit request" }));

    await waitFor(() => {
      expect(apiRequest).toHaveBeenCalledWith("/api/v1/leave/apply", {
        method: "POST",
        body: {
          leaveTypeId: "annual",
          startDate: "2026-04-02",
          endDate: "2026-04-03",
          reason: "Family event",
        },
      });
    });
  });

  it("shows load errors and retries the API request", async () => {
    let failFirstLoad = true;
    apiRequest.mockImplementation((path) => {
      if (path === "/api/v1/leave-types" && failFirstLoad) {
        failFirstLoad = false;
        return Promise.reject(new Error("Leave API unavailable"));
      }
      if (path === "/api/v1/leave-types") return Promise.resolve({ data: leaveTypes });
      if (path === "/api/v1/leave/balance") return Promise.resolve({ data: leaveBalance });
      return Promise.resolve({ data: leaveRequests });
    });
    render(<LeaveWorkspace />);

    expect((await screen.findByRole("alert")).textContent).toContain("Leave API unavailable");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(screen.getByText("PENDING")).toBeTruthy();
  });

  it("shows loading and empty states and disables submission without leave types", async () => {
    let resolveTypes;
    apiRequest.mockImplementation((path) => {
      if (path === "/api/v1/leave-types") {
        return new Promise((resolve) => { resolveTypes = resolve; });
      }
      return Promise.resolve({ data: [] });
    });
    render(<LeaveWorkspace />);

    expect(screen.getByText("Loading leave data…")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Submit request" }).disabled).toBe(true);

    await act(async () => resolveTypes({ data: [] }));
    expect(await screen.findByText("No leave requests found.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Submit request" }).disabled).toBe(true);
  });

  it("enforces required form fields and preserves input when submission fails", async () => {
    apiRequest.mockImplementation((path) => {
      if (path === "/api/v1/leave-types") return Promise.resolve({ data: leaveTypes });
      if (path === "/api/v1/leave/balance") return Promise.resolve({ data: leaveBalance });
      if (path === "/api/v1/leave/my") return Promise.resolve({ data: leaveRequests });
      if (path === "/api/v1/leave/apply") return Promise.reject(new Error("Request failed"));
      return Promise.resolve({});
    });
    render(<LeaveWorkspace />);
    await screen.findByRole("option", { name: "Annual leave" });

    fireEvent.click(screen.getByRole("button", { name: "Submit request" }));
    expect(screen.getByLabelText("Leave type").required).toBe(true);
    expect(apiRequest.mock.calls.some(([path]) => path === "/api/v1/leave/apply")).toBe(false);

    fireEvent.change(screen.getByLabelText("Leave type"), { target: { value: "annual" } });
    fireEvent.change(screen.getByLabelText("Start date"), { target: { value: "2026-05-01" } });
    fireEvent.change(screen.getByLabelText("End date"), { target: { value: "2026-05-02" } });
    fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "Family event" } });
    fireEvent.click(screen.getByRole("button", { name: "Submit request" }));

    expect((await screen.findByRole("alert")).textContent).toContain("Request failed");
    expect(screen.getByLabelText("Reason").value).toBe("Family event");
  });
});
