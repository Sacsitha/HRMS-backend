import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import EnrollCourseWorkspace from "./EnrollCourseWorkspace.jsx";

const courses = [{
  id: 7,
  title: "Secure Collaboration",
  description: "Practical skills for teams.",
  category: "Security",
  level: "Beginner",
  durationDays: 2,
  trainer: "Jordan Lee",
}];

afterEach(cleanup);

describe("EnrollCourseWorkspace", () => {
  it("submits enrollment details and trims comments", async () => {
    const onEnroll = vi.fn().mockResolvedValue(true);
    render(
      <EnrollCourseWorkspace
        courses={courses}
        initialCourseId={7}
        onCancel={vi.fn()}
        onEnroll={onEnroll}
      />,
    );

    fireEvent.change(screen.getByLabelText(/Start Date/), { target: { value: "2026-04-01" } });
    fireEvent.change(screen.getByLabelText(/End Date/), { target: { value: "2026-04-02" } });
    fireEvent.change(screen.getByLabelText("Mode"), { target: { value: "Online" } });
    fireEvent.change(screen.getByLabelText(/Comments/), { target: { value: "  Please include materials.  " } });
    fireEvent.click(screen.getByRole("button", { name: "Enroll" }));

    await waitFor(() => {
      expect(onEnroll).toHaveBeenCalledWith(7, {
        startDate: "2026-04-01",
        endDate: "2026-04-02",
        mode: "Online",
        comments: "Please include materials.",
      });
    });
  });

  it("shows enrollment failures without losing the form", async () => {
    const onEnroll = vi.fn().mockRejectedValue(new Error("Course is full"));
    render(
      <EnrollCourseWorkspace
        courses={courses}
        initialCourseId={7}
        onCancel={vi.fn()}
        onEnroll={onEnroll}
      />,
    );
    fireEvent.change(screen.getByLabelText("Mode"), { target: { value: "Online" } });
    fireEvent.click(screen.getByRole("button", { name: "Enroll" }));

    expect((await screen.findByRole("alert")).textContent).toContain("Course is full");
    expect(screen.getByLabelText("Course").value).toBe("7");
  });

  it("validates required selections and rejects an end date before the start date", () => {
    const onEnroll = vi.fn();
    render(
      <EnrollCourseWorkspace
        courses={courses}
        initialCourseId={7}
        onCancel={vi.fn()}
        onEnroll={onEnroll}
      />,
    );

    expect(screen.getByLabelText("Mode").required).toBe(true);
    fireEvent.change(screen.getByLabelText("Mode"), { target: { value: "Online" } });
    fireEvent.change(screen.getByLabelText(/Start Date/), { target: { value: "2026-04-02" } });
    fireEvent.change(screen.getByLabelText(/End Date/), { target: { value: "2026-04-01" } });
    fireEvent.submit(screen.getByLabelText(/Comments/).closest("form"));

    expect(screen.getByRole("alert").textContent).toContain(
      "The end date must be on or after the start date.",
    );
    expect(onEnroll).not.toHaveBeenCalled();
  });

  it("handles stale or empty course lists and supports cancel navigation", async () => {
    const onEnroll = vi.fn().mockResolvedValue(false);
    const onCancel = vi.fn();
    const { rerender } = render(
      <EnrollCourseWorkspace
        courses={courses}
        initialCourseId={7}
        onCancel={onCancel}
        onEnroll={onEnroll}
      />,
    );
    fireEvent.change(screen.getByLabelText("Mode"), { target: { value: "Online" } });
    fireEvent.click(screen.getByRole("button", { name: "Enroll" }));
    expect((await screen.findByRole("alert")).textContent).toContain("no longer available");

    rerender(
      <EnrollCourseWorkspace
        courses={[]}
        initialCourseId={7}
        onCancel={onCancel}
        onEnroll={onEnroll}
      />,
    );
    expect(screen.getByText("Select an available course to see its details.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Enroll" }).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Back to My Trainings" }));
    expect(onCancel).toHaveBeenCalledOnce();
  });
});
