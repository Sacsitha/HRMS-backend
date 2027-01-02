import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import TrainingWorkspace from "./TrainingWorkspace.jsx";

const courses = [
  {
    id: 1,
    title: "Secure Collaboration",
    description: "Practical skills for teams.",
    category: "Security",
    level: "Beginner",
    durationDays: 2,
    trainer: "Jordan Lee",
    status: "available",
  },
  {
    id: 2,
    title: "People Management",
    category: "Leadership",
    level: "Intermediate",
    durationDays: 1,
    trainer: "Sam Rivera",
    status: "enrolled",
    startDate: "2026-04-01",
    endDate: "2026-04-01",
  },
  {
    id: 3,
    title: "Workplace Basics",
    category: "Orientation",
    level: "Beginner",
    durationDays: 1,
    trainer: "Alex Morgan",
    status: "completed",
  },
];

afterEach(cleanup);

describe("TrainingWorkspace", () => {
  it("filters courses by status and starts enrollment for an available course", () => {
    const onEnroll = vi.fn();
    render(<TrainingWorkspace courses={courses} onEnroll={onEnroll} />);

    const availableCard = screen.getByText("Secure Collaboration").closest("article");
    fireEvent.click(within(availableCard).getByRole("button", { name: "Enroll Course" }));
    expect(onEnroll).toHaveBeenCalledWith(1);

    fireEvent.click(screen.getByRole("button", { name: /Enrolled/ }));
    expect(screen.getByRole("cell", { name: "People Management" })).toBeTruthy();
    expect(screen.queryByRole("article", { name: /Secure Collaboration/ })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Completed/ }));
    expect(screen.getByRole("cell", { name: "Workplace Basics" })).toBeTruthy();
  });

  it("shows zero counts and empty states for each training status", () => {
    render(<TrainingWorkspace courses={[]} onEnroll={vi.fn()} />);

    for (const status of ["Enrolled", "Completed", "Available"]) {
      const filter = screen.getByRole("button", { name: new RegExp(`${status} 0`) });
      fireEvent.click(filter);
      expect(filter.getAttribute("aria-pressed")).toBe("true");

      if (status === "Available") {
        expect(screen.getByText("There are no available courses right now.")).toBeTruthy();
      } else {
        expect(screen.getByText(`No ${status.toLowerCase()} courses to show.`)).toBeTruthy();
      }
    }
  });

  it("formats scheduled dates and preserves invalid date text in course rows", () => {
    const enrolledCourse = {
      ...courses[1],
      startDate: "Not scheduled",
      endDate: "not-a-date",
    };
    render(<TrainingWorkspace courses={[enrolledCourse]} onEnroll={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Enrolled/ }));

    expect(screen.getByRole("cell", { name: "Not scheduled" })).toBeTruthy();
    expect(screen.getByRole("cell", { name: "not-a-date" })).toBeTruthy();
  });
});
