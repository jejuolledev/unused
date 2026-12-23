import { defineConfig } from "@playwright/test";

/** These run against the live testnet contract, so they are slow and need the internet. */
export default defineConfig({
  testDir: "e2e",
  timeout: 240_000,
  expect: { timeout: 60_000 },
  workers: 1,
  reporter: "list",
  use: { baseURL: "http://localhost:5199", trace: "retain-on-failure" },
  webServer: {
    command: "npx vite build && npx vite preview",
    url: "http://localhost:5199",
    reuseExistingServer: false,
  },
});
