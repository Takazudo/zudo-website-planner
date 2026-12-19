import { defineConfig, devices } from "@playwright/test";

const PUBLISHED_PORT = 4311;
const LOCAL_PORT = 4312;

const PUBLISHED_URL = `http://127.0.0.1:${PUBLISHED_PORT}/`;
const LOCAL_URL = `http://127.0.0.1:${LOCAL_PORT}/`;

const desktop = { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };

export default defineConfig({
  testDir: "tests/e2e",
  outputDir: "test-results",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 7_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : [["list"]],
  globalSetup: "./tests/e2e/support/global-setup.ts",
  globalTeardown: "./tests/e2e/support/global-teardown.ts",
  use: { ...desktop, trace: "off", screenshot: "only-on-failure" },
  projects: [
    {
      name: "published",
      testMatch: /published\/.*\.spec\.ts/,
      use: { baseURL: PUBLISHED_URL },
    },
    {
      // The local project edits apps/demo/planner/*.json through the real dev API. Global setup
      // refuses to start on uncommitted planner changes and backs the files up to the OS temp dir;
      // the page fixture restores them around every local test and global teardown restores them
      // and fails if git still sees a change. One worker, because all tests share one dev server.
      // The allowEdit=false test runs its own dev server on a temp copy of the demo (port 4313).
      name: "local",
      testMatch: /local\/.*\.spec\.ts/,
      fullyParallel: false,
      workers: 1,
      use: { baseURL: LOCAL_URL },
    },
  ],
  webServer: [
    {
      // Webservers start in order, so the static build finishes before the dev server starts.
      command: `npm run build -w zudo-website-planner-demo && cd apps/demo && npx zfb preview --host 127.0.0.1 --port ${PUBLISHED_PORT}`,
      url: PUBLISHED_URL,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
      stdout: "ignore",
      stderr: "pipe",
    },
    {
      command: `npx zfb dev --host 127.0.0.1 --port ${LOCAL_PORT} --scratch-dir .zfb-build/e2e-dev`,
      cwd: "apps/demo",
      url: LOCAL_URL,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
      stdout: "ignore",
      stderr: "pipe",
    },
  ],
});
