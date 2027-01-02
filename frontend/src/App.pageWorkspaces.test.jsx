import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App.jsx";
import { apiRequest } from "./api.js";

vi.mock("./api.js", () => ({
  apiRequest: vi.fn(),
}));

vi.mock("./components/Sidebar.jsx", () => ({
  default: ({ onNavigate }) => (
    <nav>
      <button onClick={() => onNavigate("dashboard")} type="button">Dashboard</button>
      <button onClick={() => onNavigate("directory")} type="button">Directory</button>
      <button onClick={() => onNavigate("performance")} type="button">Performance</button>
      <button onClick={() => onNavigate("training")} type="button">Training</button>
      <button onClick={() => onNavigate("recruitment")} type="button">Recruitment</button>
    </nav>
  ),
}));

vi.mock("./components/ReportsWorkspace.jsx", () => ({
  default: () => <h1>Reports &amp; Analytics</h1>,
}));

function setSessionRole(role = "HR Manager") {
  apiRequest.mockImplementation((path) => {
    if (path === "/api/employees/me") {
      return Promise.resolve({
        employee: {
          employeeId: "E-1",
          fullName: "Test User",
          email: "test@example.com",
          roles: [role],
        },
      });
    }
    if (path === "/api/v1/dashboard/summary") {
      return Promise.resolve({
        data: {
          headcount: { totalEmployees: 18, activeEmployees: { available: true } },
          leave: { pending: 2 },
          recruitment: { vacancies: { open: 3 }, applicants: { total: 7 } },
          attendance: { presentToday: 12 },
        },
      });
    }
    if (path.startsWith("/api/employees?")) {
      return Promise.resolve({
        employees: [{
          employeeId: "E-2",
          fullName: "Taylor Example",
          email: "taylor@example.com",
          department: { name: "People" },
          position: { name: "Analyst" },
          isActive: true,
        }],
        pagination: { page: 1, totalPages: 1, total: 1 },
      });
    }
    if (path.startsWith("/api/v1/performance-goals/employee/")) {
      return Promise.resolve({
        data: {
          items: [{
            goalId: 12,
            title: "Improve onboarding",
            dueDate: "2027-03-31T00:00:00.000Z",
            progress: 50,
            status: "InProgress",
          }],
          summary: {
            totalGoals: 1,
            averageProgress: 50,
            statusCounts: { InProgress: 1 },
          },
        },
      });
    }
    return Promise.resolve({});
  });
}

describe("App page workspaces", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(cleanup);

  it("renders dashboard metrics and ignores attendance summary data", async () => {
    setSessionRole();
    render(<App />);

    expect(await screen.findByText("18")).toBeTruthy();
    expect(screen.getByText("2")).toBeTruthy();
    expect(screen.getByText("3")).toBeTruthy();
    expect(screen.getByText("7")).toBeTruthy();
    expect(screen.queryByText("12")).toBeNull();
    expect(screen.queryByText(/attendance/i)).toBeNull();
  });

  it("shows dashboard loading and reports summary failures", async () => {
    let rejectSummary;
    apiRequest.mockImplementation((path) => {
      if (path === "/api/employees/me") {
        return Promise.resolve({ employee: { employeeId: "E-1", roles: ["HR Manager"] } });
      }
      if (path === "/api/v1/dashboard/summary") {
        return new Promise((resolve, reject) => { rejectSummary = reject; });
      }
      return Promise.resolve({});
    });
    render(<App />);

    expect(await screen.findByText("Loading dashboard data…")).toBeTruthy();
    await act(async () => rejectSummary(new Error("Summary unavailable")));
    expect((await screen.findByRole("alert")).textContent).toContain("Summary unavailable");
  });

  it("renders fallback dashboard metrics when summary values are unavailable", async () => {
    apiRequest.mockImplementation((path) => {
      if (path === "/api/employees/me") {
        return Promise.resolve({
          employee: { employeeId: "E-1", roles: ["HR Manager"] },
        });
      }
      if (path === "/api/v1/dashboard/summary") {
        return Promise.resolve({
          data: { headcount: { activeEmployees: { available: false } } },
        });
      }
      return Promise.resolve({});
    });
    render(<App />);

    await screen.findByText(/Active employee totals aren’t available/);
    expect(screen.getAllByText("—")).toHaveLength(4);
    expect(screen.queryByText(/attendance/i)).toBeNull();
  });

  it("loads directory rows and sends the employee search query", async () => {
    setSessionRole();
    render(<App />);
    await screen.findByRole("heading", { name: "Dashboard" });

    fireEvent.click(screen.getByRole("button", { name: "Directory" }));
    expect(await screen.findByText("Taylor Example")).toBeTruthy();
    expect(apiRequest).toHaveBeenCalledWith(
      "/api/employees?page=1&limit=20",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );

    fireEvent.change(screen.getByRole("textbox", { name: "Search employees" }), {
      target: { value: "Taylor" },
    });
    await waitFor(() => {
      expect(apiRequest).toHaveBeenCalledWith(
        "/api/employees?page=1&limit=20&search=Taylor",
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      );
    });
  });

  it("keeps Directory loading until results arrive and paginates the result set", async () => {
    const directoryResolvers = [];
    apiRequest.mockImplementation((path) => {
      if (path === "/api/employees/me") {
        return Promise.resolve({
          employee: { employeeId: "E-1", roles: ["HR Manager"] },
        });
      }
      if (path === "/api/v1/dashboard/summary") return Promise.resolve({ data: {} });
      if (path.startsWith("/api/employees?")) {
        return new Promise((resolve) => directoryResolvers.push(resolve));
      }
      return Promise.resolve({});
    });
    render(<App />);
    await screen.findByRole("heading", { name: "Dashboard" });
    fireEvent.click(screen.getByRole("button", { name: "Directory" }));

    expect(await screen.findByText("Loading employees…")).toBeTruthy();
    await waitFor(() => expect(directoryResolvers).toHaveLength(1));
    expect(screen.getByRole("button", { name: "Next" }).disabled).toBe(true);

    await act(async () => directoryResolvers[0]({
      employees: [{
        employeeId: "E-2",
        fullName: "Taylor Example",
        email: "taylor@example.com",
        department: { name: "People" },
        position: { name: "Analyst" },
        isActive: true,
      }],
      pagination: { page: 1, totalPages: 2, total: 21 },
    }));
    expect(await screen.findByText("Taylor Example")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Next" }).disabled).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => expect(directoryResolvers).toHaveLength(2));
    expect(apiRequest).toHaveBeenCalledWith(
      "/api/employees?page=2&limit=20",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    await act(async () => directoryResolvers[1]({
      employees: [],
      pagination: { page: 2, totalPages: 2, total: 21 },
    }));
    expect(await screen.findByText("No employees found.")).toBeTruthy();
  });

  it("reports an invalid Directory response and retries with valid data", async () => {
    let directoryLoads = 0;
    apiRequest.mockImplementation((path) => {
      if (path === "/api/employees/me") {
        return Promise.resolve({
          employee: { employeeId: "E-1", roles: ["HR Manager"] },
        });
      }
      if (path === "/api/v1/dashboard/summary") return Promise.resolve({ data: {} });
      if (path.startsWith("/api/employees?")) {
        directoryLoads += 1;
        return Promise.resolve(directoryLoads === 1
          ? { employees: [] }
          : { employees: [], pagination: { page: 1, totalPages: 0, total: 0 } });
      }
      return Promise.resolve({});
    });
    render(<App />);
    await screen.findByRole("heading", { name: "Dashboard" });
    fireEvent.click(screen.getByRole("button", { name: "Directory" }));

    expect((await screen.findByRole("alert")).textContent).toContain("unexpected employee list");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("No employees found.")).toBeTruthy();
    expect(directoryLoads).toBe(2);
  });

  it("shows directory API failures and retries the request", async () => {
    setSessionRole();
    apiRequest.mockImplementation((path) => {
      if (path === "/api/employees/me") {
        return Promise.resolve({
          employee: { employeeId: "E-1", roles: ["HR Manager"] },
        });
      }
      if (path === "/api/v1/dashboard/summary") return Promise.resolve({ data: {} });
      if (path.startsWith("/api/employees?")) {
        return Promise.reject(new Error("Directory unavailable"));
      }
      return Promise.resolve({});
    });
    render(<App />);
    await screen.findByRole("heading", { name: "Dashboard" });
    fireEvent.click(screen.getByRole("button", { name: "Directory" }));

    expect((await screen.findByRole("alert")).textContent).toContain("Directory unavailable");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => {
      expect(apiRequest.mock.calls.filter(([path]) => path.startsWith("/api/employees?"))).toHaveLength(2);
    });
  });

  it("shows empty directory and performance states", async () => {
    apiRequest.mockImplementation((path) => {
      if (path === "/api/employees/me") {
        return Promise.resolve({
          employee: { employeeId: "E-1", roles: ["HR Manager"] },
        });
      }
      if (path === "/api/v1/dashboard/summary") return Promise.resolve({ data: {} });
      if (path.startsWith("/api/employees?")) {
        return Promise.resolve({
          employees: [],
          pagination: { page: 1, totalPages: 0, total: 0 },
        });
      }
      if (path.startsWith("/api/v1/performance-goals/employee/")) {
        return Promise.resolve({
          data: {
            items: [],
            summary: { totalGoals: 0, averageProgress: 0, statusCounts: {} },
          },
        });
      }
      return Promise.resolve({});
    });
    render(<App />);
    await screen.findByRole("heading", { name: "Dashboard" });

    fireEvent.click(screen.getByRole("button", { name: "Directory" }));
    expect(await screen.findByText("No employees found.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Performance" }));
    expect(await screen.findByText("No performance goals are assigned.")).toBeTruthy();
  });

  it("shows training loading and errors, then retries successfully", async () => {
    let courseLoads = 0;
    apiRequest.mockImplementation((path) => {
      if (path === "/api/employees/me") {
        return Promise.resolve({
          employee: { employeeId: "E-1", roles: ["HR Manager"] },
        });
      }
      if (path === "/api/v1/dashboard/summary") return Promise.resolve({ data: {} });
      if (path === "/api/training/courses") {
        courseLoads += 1;
        if (courseLoads === 1) return Promise.reject(new Error("Courses unavailable"));
        return Promise.resolve({
          courses: [{
            id: 8,
            title: "Secure Collaboration",
            description: "Practical skills for teams.",
            category: "Security",
            level: "Beginner",
            durationDays: 2,
            trainer: "Jordan Lee",
            status: "available",
          }],
        });
      }
      return Promise.resolve({});
    });
    render(<App />);
    await screen.findByRole("heading", { name: "Dashboard" });
    fireEvent.click(screen.getAllByRole("button", { name: "Training" })[0]);

    expect((await screen.findByRole("alert")).textContent).toContain("Courses unavailable");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Secure Collaboration")).toBeTruthy();
    expect(courseLoads).toBe(2);
  });

  it("loads performance goal metrics and reports API failures", async () => {
    setSessionRole();
    render(<App />);
    await screen.findByRole("heading", { name: "Dashboard" });

    fireEvent.click(screen.getByRole("button", { name: "Performance" }));
    expect(await screen.findByText("Improve onboarding")).toBeTruthy();
    expect(screen.getByText("Average progress").parentElement.textContent).toContain("50%");

    cleanup();
    vi.clearAllMocks();
    apiRequest.mockImplementation((path) => {
      if (path === "/api/employees/me") {
        return Promise.resolve({
          employee: { employeeId: "E-1", roles: ["HR Manager"] },
        });
      }
      if (path === "/api/v1/dashboard/summary") return Promise.resolve({ data: {} });
      if (path.startsWith("/api/v1/performance-goals/employee/")) {
        return Promise.reject(new Error("Goals unavailable"));
      }
      return Promise.resolve({});
    });
    render(<App />);
    await screen.findByRole("heading", { name: "Dashboard" });
    fireEvent.click(screen.getByRole("button", { name: "Performance" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Goals unavailable");
  });

  it("shows Performance loading while goals are pending", async () => {
    let resolveGoals;
    apiRequest.mockImplementation((path) => {
      if (path === "/api/employees/me") {
        return Promise.resolve({
          employee: { employeeId: "E-1", roles: ["HR Manager"] },
        });
      }
      if (path === "/api/v1/dashboard/summary") return Promise.resolve({ data: {} });
      if (path.startsWith("/api/v1/performance-goals/employee/")) {
        return new Promise((resolve) => { resolveGoals = resolve; });
      }
      return Promise.resolve({});
    });
    render(<App />);
    await screen.findByRole("heading", { name: "Dashboard" });
    fireEvent.click(screen.getByRole("button", { name: "Performance" }));

    expect(await screen.findByText("Loading performance goals…")).toBeTruthy();
    await waitFor(() => expect(resolveGoals).toBeTypeOf("function"));
    await act(async () => resolveGoals({
      data: {
        items: [],
        summary: { totalGoals: 0, averageProgress: 0, statusCounts: {} },
      },
    }));
    expect(await screen.findByText("No performance goals are assigned.")).toBeTruthy();
  });

  it("reports a missing employee ID without requesting Performance goals", async () => {
    let profileLoads = 0;
    apiRequest.mockImplementation((path) => {
      if (path === "/api/employees/me") {
        profileLoads += 1;
        return Promise.resolve({
          employee: profileLoads === 1
            ? { employeeId: "E-1", roles: ["HR Manager"] }
            : { roles: ["HR Manager"] },
        });
      }
      if (path === "/api/v1/dashboard/summary") return Promise.resolve({ data: {} });
      return Promise.resolve({});
    });
    render(<App />);
    await screen.findByRole("heading", { name: "Dashboard" });
    fireEvent.click(screen.getByRole("button", { name: "Performance" }));

    expect((await screen.findByRole("alert")).textContent).toContain("did not return your employee ID");
    expect(apiRequest.mock.calls.some(([path]) => (
      path.startsWith("/api/v1/performance-goals/employee/")
    ))).toBe(false);
  });

  it("renders the generic placeholder for other application workspaces", async () => {
    setSessionRole();
    render(<App />);
    await screen.findByRole("heading", { name: "Dashboard" });

    fireEvent.click(screen.getByRole("button", { name: "Recruitment" }));
    expect(await screen.findByRole("heading", { name: "Recruitment" })).toBeTruthy();
  });

  it("shows Training loading until an empty course list arrives", async () => {
    let resolveCourses;
    apiRequest.mockImplementation((path) => {
      if (path === "/api/employees/me") {
        return Promise.resolve({
          employee: { employeeId: "E-1", roles: ["HR Manager"] },
        });
      }
      if (path === "/api/v1/dashboard/summary") return Promise.resolve({ data: {} });
      if (path === "/api/training/courses") {
        return new Promise((resolve) => { resolveCourses = resolve; });
      }
      return Promise.resolve({});
    });
    render(<App />);
    await screen.findByRole("heading", { name: "Dashboard" });
    fireEvent.click(screen.getAllByRole("button", { name: "Training" })[0]);

    expect(await screen.findByText("Loading training courses…")).toBeTruthy();
    await waitFor(() => expect(resolveCourses).toBeTypeOf("function"));
    await act(async () => resolveCourses({ courses: [] }));
    expect(await screen.findByText("There are no available courses right now.")).toBeTruthy();
  });
});
