# Tests

- Pure logic: Vitest in `packages/*/test`. Markup, focus, pointer, CSS or layout: Playwright `published`. Saving: Playwright `local`. Specs live in `tests/e2e/{published,local,demo}/`; anywhere else they would not run.
- Select by role and accessible name, through the helpers in `tests/e2e/support/`. Never by `title`.
- No fixed waits without a written reason. Load the page once per test unless the reload is the subject.
- Never weaken, skip or retry a test to get green. When you remove one, name what still covers its behavior.

Details: `apps/docs/src/content/docs/development/testing.mdx`.
