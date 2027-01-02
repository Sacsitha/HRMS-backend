import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { apiRequest } from "../api/client.js";
import AuthExperience from "./AuthExperience.jsx";

vi.mock("../api/client.js", () => ({ apiRequest: vi.fn() }));

describe("AuthExperience error handling", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.clearAllMocks();
  });

  it("shows a sign-in API error and lets the user retry", async () => {
    const user = userEvent.setup();
    apiRequest.mockRejectedValueOnce(new Error("Invalid email or password."));
    render(<AuthExperience onAuthenticated={vi.fn()} />);

    await user.type(screen.getByLabelText("Email Address"), "test@example.invalid");
    await user.type(screen.getByLabelText("Password"), "wrong-password");
    await user.click(screen.getByRole("button", { name: "Sign In" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Invalid email or password.");
    expect(screen.getByRole("button", { name: "Sign In" })).toBeEnabled();
  });

  it("does not submit verification until both six-digit codes are entered", async () => {
    const user = userEvent.setup();
    apiRequest.mockResolvedValueOnce({ challengeId: "challenge-1", expiresIn: 300 });
    render(<AuthExperience onAuthenticated={vi.fn()} />);

    await user.type(screen.getByLabelText("Email Address"), "test@example.invalid");
    await user.type(screen.getByLabelText("Password"), "valid-password");
    await user.click(screen.getByRole("button", { name: "Sign In" }));
    await user.click(await screen.findByRole("button", { name: "Verify & Continue" }));

    expect(screen.getByRole("alert")).toHaveTextContent("Enter both six-digit verification codes.");
    expect(apiRequest).toHaveBeenCalledTimes(1);
  });
});
