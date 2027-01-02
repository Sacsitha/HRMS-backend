import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import Dashboard from "./Dashboard.jsx";

describe("employee dashboard quick access", () => {
  it("shows links to attendance, performance, and the AI chatbot when dashboard data is unavailable", () => {
    const onNavigate = vi.fn();
    render(
      <Dashboard
        activeRole="Employee"
        dashboardSummary={null}
        onNavigate={onNavigate}
        user={{ email: "employee@example.invalid" }}
      />,
    );

    for (const [label, view] of [
      ["Attendance", "attendance"],
      ["Performance", "performance"],
      ["AI Chatbot", "chatbot"],
    ]) {
      fireEvent.click(screen.getByRole("button", { name: label }));
      expect(onNavigate).toHaveBeenLastCalledWith(view);
    }
  });

  it("does not show employee quick access for other roles", () => {
    render(
      <Dashboard
        activeRole="HR Manager"
        dashboardSummary={null}
        onNavigate={vi.fn()}
        user={{ email: "manager@example.invalid" }}
      />,
    );

    expect(screen.queryByRole("heading", { name: "Quick access" })).not.toBeInTheDocument();
  });
});
