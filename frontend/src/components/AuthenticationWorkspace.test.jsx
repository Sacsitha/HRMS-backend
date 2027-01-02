import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../api/client.js", () => ({
  ApiError: class ApiError extends Error {},
  apiRequest: vi.fn(),
}));

import { apiRequest } from "../api/client.js";
import AuthenticationWorkspace from "./AuthenticationWorkspace.jsx";

describe("AuthenticationWorkspace", () => {
  beforeEach(() => {
    apiRequest.mockReset();
  });

  it("starts email verification after valid credentials", async () => {
    apiRequest.mockResolvedValue({
      challengeId: "challenge-1",
      nextStep: "email",
    });
    const user = userEvent.setup();

    render(<AuthenticationWorkspace onAuthenticated={vi.fn()} />);

    await user.type(screen.getByLabelText(/Email address/), "hr@example.com");
    await user.type(screen.getByLabelText(/Password/), "Password123!");
    await user.click(screen.getByRole("button", { name: "Continue" }));

    expect(await screen.findByRole("heading", { name: "Verify your email" })).toBeInTheDocument();
    expect(apiRequest).toHaveBeenCalledWith("/auth/login", {
      method: "POST",
      body: { email: "hr@example.com", password: "Password123!" },
    });
  });

  it("shows an API error when login fails", async () => {
    apiRequest.mockRejectedValue(new Error("Invalid credentials"));
    const user = userEvent.setup();

    render(<AuthenticationWorkspace onAuthenticated={vi.fn()} />);

    await user.type(screen.getByLabelText(/Email address/), "hr@example.com");
    await user.type(screen.getByLabelText(/Password/), "wrong-password");
    await user.click(screen.getByRole("button", { name: "Continue" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Invalid credentials");
  });

  it("completes email and SMS verification", async () => {
    apiRequest
      .mockResolvedValueOnce({ challengeId: "challenge-1", nextStep: "email" })
      .mockResolvedValueOnce({ nextStep: "sms" })
      .mockResolvedValueOnce({ token: "access-token" });
    const onAuthenticated = vi.fn();
    const user = userEvent.setup();

    render(<AuthenticationWorkspace onAuthenticated={onAuthenticated} />);

    await user.type(screen.getByLabelText(/Email address/), "hr@example.com");
    await user.type(screen.getByLabelText(/Password/), "Password123!");
    await user.click(screen.getByRole("button", { name: "Continue" }));

    const emailCode = await screen.findByLabelText(/Email verification code/);
    fireEvent.change(emailCode, { target: { value: "123456" } });
    fireEvent.submit(emailCode.closest("form"));

    expect(await screen.findByRole("heading", { name: "Verify your phone" })).toBeInTheDocument();
    const smsCode = screen.getByLabelText(/SMS verification code/);
    fireEvent.change(smsCode, { target: { value: "654321" } });
    fireEvent.submit(smsCode.closest("form"));

    await waitFor(() => {
      expect(onAuthenticated).toHaveBeenCalledWith("access-token");
    });
  });
});
