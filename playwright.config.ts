import { defineConfig } from "@playwright/test";

export default defineConfig({
  testMatch: "**/tests/*.spec.ts",
  workers: 1,
  use: {
    baseURL: "http://127.0.0.1:3107",
    channel: process.platform === "win32" ? "msedge" : undefined,
    viewport: { width: 1440, height: 900 },
  },
  webServer: {
    command: "npm run start -- --hostname 127.0.0.1 --port 3107",
    url: "http://127.0.0.1:3107/create",
    env: { MOCK_AI: "1" },
  },
});
