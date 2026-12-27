---
name: l-zudo-bump
description: Plan first-party npm updates with optional exact package names, --json and --dry-run.
disable-model-invocation: true
---

# l-zudo-bump

On proxy networks set NODE_USE_ENV_PROXY=1. After the normal root npm ci use `node scripts/agent-workflows/resolve-bumps.mjs all --json` or replace all with exact names. Default is plan only. Dry-run forbids installs, copies, edits and commits, even with --apply. Stop if prerequisites are missing. Review stale tags, same-line prereleases and graduation with the owner. Compare published notes and npm diff for each package, check peers and consumer compatibility separately. Inspect templates, catalogs, overrides, ZUDO_DEPS_PINS.md if present, generated pins (especially RUNTIME_VERSION), vendored resources and workspace co-versions even with zero changes.

Only after explicit review run the same command with --apply <plan-id> using the reviewed plan ID. Adapt consumers and approved pins together. Use mise Node and npm install at each affected lock root, then frozen installs and applicable CONTRIBUTING checks including docs separately. Record old/new, reasons, tests and unresolved issues. Never release.

A peer conflict blocks the entire apply. Agree on a compatible version or tested peer range change with the owner, or defer the update. Review the revised plan ID before applying. Never widen a peer silently.
