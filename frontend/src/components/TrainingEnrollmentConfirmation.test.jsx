import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import TrainingEnrollmentConfirmation from "./TrainingEnrollmentConfirmation.jsx";

afterEach(cleanup);

describe("TrainingEnrollmentConfirmation", () => {
  it("shows enrollment details and returns to trainings", () => {
    const onNavigateToTrainings = vi.fn();
    render(
      <TrainingEnrollmentConfirmation
        course={{
          title: "Secure Collaboration",
          trainer: "Jordan Lee",
          enrollmentStartDate: "2026-04-01",
          startDate: "2026-04-02",
          enrollmentEndDate: "2026-04-02",
          endDate: "2026-04-03",
          mode: "Online",
          status: "enrolled",
          durationDays: 2,
          progress: 25,
        }}
        onNavigateToTrainings={onNavigateToTrainings}
      />,
    );

    expect(screen.getByRole("heading", { name: "Enrollment Successful!" })).toBeTruthy();
    expect(screen.getByText("Secure Collaboration")).toBeTruthy();
    expect(screen.getByRole("progressbar", { name: "Training progress" }).getAttribute("aria-valuenow")).toBe("25");
    fireEvent.click(screen.getByRole("button", { name: "Back to My Trainings" }));
    expect(onNavigateToTrainings).toHaveBeenCalledOnce();
  });

  it("uses fallback schedule values and defaults missing progress to zero", () => {
    const onNavigateToTrainings = vi.fn();
    render(
      <TrainingEnrollmentConfirmation
        course={{
          title: "Workplace Basics",
          trainer: "Alex Morgan",
          startDate: "Not scheduled",
          endDate: "Not scheduled",
          mode: "In person",
          status: "completed",
          durationDays: 1,
        }}
        onNavigateToTrainings={onNavigateToTrainings}
      />,
    );

    expect(screen.getAllByText("Not scheduled")).toHaveLength(2);
    expect(screen.getByText("1 day")).toBeTruthy();
    expect(screen.getByRole("progressbar", { name: "Training progress" }).getAttribute("aria-valuenow")).toBe("0");

    fireEvent.click(screen.getByRole("button", { name: "View My Trainings" }));
    expect(onNavigateToTrainings).toHaveBeenCalledOnce();
  });
});
