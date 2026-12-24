import { defineConfig, devices } from "@playwright/test";

const PUBLISHED_PORT = 4311;
const LOCAL_PORT = 4312;
const DEMO_PORT = 4314;
const FIXTURE_SITE = "tests/e2e/fixture-site";

const PUBLISHED_URL = `http://127.0.0.1:${PUBLISHED_PORT}/`;
const LOCAL_URL = `http://127.0.0.1:${LOCAL_PORT}/`;
const DEMO_URL = `http://127.0.0.1:${DEMO_PORT}/`;

const desktop = { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };

export default defineConfig({
  testDir: "tests/e2e",
  outputDir: "test-results",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // A retry records why a test failed once; it does not turn the run green.
  retries: process.env.CI ? 1 : 0,
  failOnFlakyTests: !!process.env.CI,
  workers: process.env.CI ? 4 : undefined,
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
      // The full public demo (apps/demo, ~800 pages over three projects) as built for production.
      name: "demo",
      testMatch: /demo\/.*\.spec\.ts/,
      use: { baseURL: DEMO_URL },
    },
    {
      // The local project edits tests/e2e/fixture-site/planner/*.json through the real dev API. Global setup
      // refuses to start on uncommitted planner changes and backs the files up to the OS temp dir;
      // the page fixture restores them around every local test and global teardown restores them
      // and fails if git still sees a change. One worker, because all tests share one dev server.
      // The allowEdit=false test runs its own dev server on a temp copy of the fixture site (port 4313).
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
      command: `cd ${FIXTURE_SITE} && npx zfb build && npx zfb preview --host 127.0.0.1 --port ${PUBLISHED_PORT}`,
      url: PUBLISHED_URL,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
      stdout: "ignore",
      stderr: "pipe",
    },
    {
      command: `npx zfb dev --host 127.0.0.1 --port ${LOCAL_PORT} --scratch-dir .zfb-build/e2e-dev`,
      cwd: FIXTURE_SITE,
      url: LOCAL_URL,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
      stdout: "ignore",
      stderr: "pipe",
    },
    {
      command: `npm run build -w zudo-website-planner-demo && cd apps/demo && npx zfb preview --host 127.0.0.1 --port ${DEMO_PORT}`,
      url: DEMO_URL,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
      stdout: "ignore",
      stderr: "pipe",
    },
  ],
});
