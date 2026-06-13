import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 60_000,
  expect: {
    timeout: 8_000,
  },
  use: {
    baseURL: "http://localhost:3005",
    trace: "on-first-retry",
  },
  webServer: [
    {
      command:
        "UV_CACHE_DIR=/private/tmp/uv-cache DATABASE_URL=sqlite:////private/tmp/pm-real-e2e.db CORS_ORIGINS=http://localhost:3005,http://127.0.0.1:3005 uv run --with-requirements requirements.txt uvicorn main:app --host 127.0.0.1 --port 8000",
      cwd: "../backend",
      url: "http://127.0.0.1:8000/api/health",
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command:
        "NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:8000 npm run dev -- --port 3005",
      url: "http://localhost:3005",
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
});
