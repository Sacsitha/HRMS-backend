import { StrictMode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const bootstrapMocks = vi.hoisted(() => ({
  createRoot: vi.fn(),
  render: vi.fn(),
  App: vi.fn(() => null),
}));

vi.mock("react-dom/client", () => ({
  createRoot: bootstrapMocks.createRoot,
}));

vi.mock("./App.jsx", () => ({
  default: bootstrapMocks.App,
}));

vi.mock("./styles.css", () => ({}));

describe("application bootstrap", () => {
  beforeEach(() => {
    vi.resetModules();
    bootstrapMocks.createRoot.mockReset();
    bootstrapMocks.render.mockReset();
    bootstrapMocks.createRoot.mockReturnValue({ render: bootstrapMocks.render });
    document.body.innerHTML = '<div id="root"></div>';
  });

  it("mounts App into the root element under StrictMode", async () => {
    const rootElement = document.getElementById("root");

    await import("./main.jsx");

    expect(bootstrapMocks.createRoot).toHaveBeenCalledOnce();
    expect(bootstrapMocks.createRoot).toHaveBeenCalledWith(rootElement);
    expect(bootstrapMocks.render).toHaveBeenCalledOnce();

    const applicationTree = bootstrapMocks.render.mock.calls[0][0];
    expect(applicationTree.type).toBe(StrictMode);
    expect(applicationTree.props.children.type).toBe(bootstrapMocks.App);
  });
});
