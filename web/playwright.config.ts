import { defineConfig, devices } from "@playwright/test";

const MOCK = "http://127.0.0.1:54398";
const PORT = 3210;

/**
 * End-to-end tests run the production build against e2e/mock-server.mjs, a local
 * stand-in for Supabase Auth and the API, so they need no network or real accounts.
 */
export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "list" : [["list"]],
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: [
    { command: "node e2e/mock-server.mjs", url: `${MOCK}/auth/v1/.well-known/jwks.json`, reuseExistingServer: false },
    {
      command: `npm run build && npx next start -p ${PORT}`,
      url: `http://localhost:${PORT}/login`,
      timeout: 180_000,
      reuseExistingServer: false,
      env: {
        NEXT_PUBLIC_SUPABASE_URL: MOCK,
        NEXT_PUBLIC_SUPABASE_ANON_KEY: "test-anon-key",
        API_URL: MOCK,
      },
    },
  ],
});
