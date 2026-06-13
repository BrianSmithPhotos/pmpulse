import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import Home from "./page";

describe("Home login flow", () => {
  it("shows login on first load and validates credentials", async () => {
    const user = userEvent.setup();
    render(<Home />);

    expect(screen.getByTestId("login-title")).toHaveTextContent("Sign In");

    await user.type(screen.getByTestId("login-username"), "wrong");
    await user.type(screen.getByTestId("login-password"), "bad");
    await user.click(screen.getByTestId("login-submit"));

    expect(screen.getByTestId("login-error")).toHaveTextContent(
      "Invalid credentials. Use user / password.",
    );
    expect(screen.queryByTestId("board-title")).not.toBeInTheDocument();
  });

  it("logs in and logs out with the expected UI transitions", async () => {
    const user = userEvent.setup();
    render(<Home />);

    await user.type(screen.getByTestId("login-username"), "user");
    await user.type(screen.getByTestId("login-password"), "password");
    await user.click(screen.getByTestId("login-submit"));

    expect(screen.getByTestId("board-title")).toHaveTextContent("Project Pulse");
    expect(screen.getByTestId("logout-button")).toBeInTheDocument();

    await user.click(screen.getByTestId("logout-button"));

    expect(screen.getByTestId("login-title")).toHaveTextContent("Sign In");
    expect(screen.queryByTestId("board-title")).not.toBeInTheDocument();
  });
});
