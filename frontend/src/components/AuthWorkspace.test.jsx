import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AuthWorkspace from "./AuthWorkspace.jsx";
import { apiRequest } from "../api.js";

vi.mock("../api.js", () => ({
  apiRequest: vi.fn(),
}));

function enterCredentials() {
  fireEvent.change(screen.getByLabelText("Email address"), {
    target: { value: "employee@example.com" },
  });
  fireEvent.change(screen.getByLabelText("Password"), {
    target: { value: "correct-password" },
  });
}

async function submitCredentials() {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  });
}

describe("AuthWorkspace", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("submits credentials and moves to verification without authenticating early", async () => {
    const onAuthenticated = vi.fn();
    apiRequest.mockResolvedValue({ challengeId: "challenge-1", resendIn: 60 });
    render(<AuthWorkspace onAuthenticated={onAuthenticated} />);
    enterCredentials();

    await submitCredentials();

    expect(apiRequest).toHaveBeenCalledWith("/api/auth/login", {
      method: "POST",
      body: { email: "employee@example.com", password: "correct-password" },
    });
    expect(await screen.findByRole("heading", { name: "Verify your sign-in" })).toBeTruthy();
    expect(screen.getByLabelText("Email verification code").required).toBe(true);
    expect(screen.getByLabelText("Email verification code").pattern).toBe("[0-9]{6}");
    expect(screen.getByLabelText("Mobile verification code").required).toBe(true);
    expect(onAuthenticated).not.toHaveBeenCalled();
  });

  it("authenticates only after submitting both verification codes", async () => {
    const onAuthenticated = vi.fn().mockResolvedValue(undefined);
    apiRequest
      .mockResolvedValueOnce({ challengeId: "challenge-2", resendIn: 60 })
      .mockResolvedValueOnce({ message: "Logged in successfully." });
    render(<AuthWorkspace onAuthenticated={onAuthenticated} />);
    enterCredentials();
    await submitCredentials();

    fireEvent.change(screen.getByLabelText("Email verification code"), {
      target: { value: "123456" },
    });
    fireEvent.change(screen.getByLabelText("Mobile verification code"), {
      target: { value: "654321" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Verify and sign in" }));
    });

    expect(apiRequest).toHaveBeenLastCalledWith("/api/auth/verify-otp", {
      method: "POST",
      body: {
        challengeId: "challenge-2",
        emailOtp: "123456",
        smsOtp: "654321",
      },
    });
    await waitFor(() => expect(onAuthenticated).toHaveBeenCalledOnce());
  });

  it("shows login API errors and stays on the credential form", async () => {
    apiRequest.mockRejectedValue(new Error("Unable to start login verification."));
    render(<AuthWorkspace onAuthenticated={vi.fn()} />);
    enterCredentials();

    await submitCredentials();

    expect((await screen.findByRole("alert")).textContent).toContain(
      "Unable to start login verification.",
    );
    expect(screen.getByRole("heading", { name: "Sign in to HRMS" })).toBeTruthy();
  });

  it("waits for the resend cooldown, then resends codes and clears old inputs", async () => {
    vi.useFakeTimers();
    apiRequest
      .mockResolvedValueOnce({ challengeId: "challenge-3", resendIn: 60 })
      .mockResolvedValueOnce({ resendIn: 60 });
    render(<AuthWorkspace onAuthenticated={vi.fn()} />);
    enterCredentials();
    await submitCredentials();

    const resendButton = screen.getByRole("button", { name: "Resend codes in 60s" });
    expect(resendButton.disabled).toBe(true);

    for (let second = 0; second < 60; second += 1) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000);
      });
    }
    fireEvent.change(screen.getByLabelText("Email verification code"), {
      target: { value: "123456" },
    });
    fireEvent.change(screen.getByLabelText("Mobile verification code"), {
      target: { value: "654321" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Resend codes" }));
    });

    expect(apiRequest).toHaveBeenLastCalledWith("/api/auth/resend-otp", {
      method: "POST",
      body: { challengeId: "challenge-3" },
    });
    expect(screen.getByLabelText("Email verification code").value).toBe("");
    expect(screen.getByLabelText("Mobile verification code").value).toBe("");
    expect(screen.getByRole("button", { name: "Resend codes in 60s" }).disabled).toBe(true);
  });
});
