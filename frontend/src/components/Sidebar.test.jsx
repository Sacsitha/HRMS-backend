import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import Sidebar from "./Sidebar.jsx";

describe("role-based sidebar navigation", () => {
  it("hides attendance and AI chatbot from administrators and HR officers", () => {
    const sharedProps = {
      activeView: "dashboard",
      onNavigate: vi.fn(),
      onSignOut: vi.fn(),
      profileName: "Test User",
    };

    for (const activeRole of ["System Administrator", "HR Officer"]) {
      const { unmount } = render(<Sidebar activeRole={activeRole} {...sharedProps} />);

      expect(screen.queryByRole("button", { name: "Attendance" })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "AI Chatbot" })).not.toBeInTheDocument();
      unmount();
    }

  });

  it("keeps other role navigation unchanged", () => {
    const sharedProps = {
      activeView: "dashboard",
      onNavigate: vi.fn(),
      onSignOut: vi.fn(),
      profileName: "Test User",
    };

    const { rerender } = render(<Sidebar activeRole="Employee" {...sharedProps} />);

    expect(screen.queryByRole("button", { name: "Attendance" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Performance" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "AI Chatbot" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Leave" })).toBeInTheDocument();

    rerender(<Sidebar activeRole="HR Manager" {...sharedProps} />);

    expect(screen.queryByRole("button", { name: "Attendance" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "AI Chatbot" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Performance" })).toBeInTheDocument();

    rerender(<Sidebar activeRole="Department Manager" {...sharedProps} />);
    expect(screen.getByRole("button", { name: "Attendance" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "AI Chatbot" })).not.toBeInTheDocument();
  });
});
