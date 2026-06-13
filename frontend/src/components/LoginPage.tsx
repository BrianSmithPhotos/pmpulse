"use client";

import { FormEvent, useState } from "react";

type LoginPageProps = {
  onLogin: (username: string, password: string) => boolean;
};

export function LoginPage({ onLogin }: LoginPageProps) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!username.trim() || !password) {
      setError("Please enter both username and password.");
      return;
    }

    const didLogin = onLogin(username, password);
    if (!didLogin) {
      setError("Invalid credentials. Use user / password.");
      return;
    }

    setError("");
  };

  return (
    <main className="loginShell">
      <section className="loginCard" aria-label="Login form">
        <p className="eyebrow">Project Management MVP</p>
        <h1 data-testid="login-title">Sign In</h1>
        <p className="loginIntro">
          Use the demo credentials to access your Kanban board.
        </p>

        <form className="loginForm" onSubmit={handleSubmit}>
          <label htmlFor="username">Username</label>
          <input
            id="username"
            name="username"
            value={username}
            autoComplete="username"
            data-testid="login-username"
            onChange={(event) => setUsername(event.target.value)}
          />

          <label htmlFor="password">Password</label>
          <input
            id="password"
            name="password"
            type="password"
            value={password}
            autoComplete="current-password"
            data-testid="login-password"
            onChange={(event) => setPassword(event.target.value)}
          />

          {error ? (
            <p className="loginError" role="alert" data-testid="login-error">
              {error}
            </p>
          ) : null}

          <button type="submit" className="primaryButton" data-testid="login-submit">
            Sign in
          </button>
        </form>
      </section>
    </main>
  );
}
