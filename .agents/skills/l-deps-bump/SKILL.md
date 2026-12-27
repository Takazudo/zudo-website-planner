---
name: l-deps-bump
description: Plan one advisory-aware composite npm update or apply a reviewed plan.
disable-model-invocation: true
---

# l-deps-bump

Use l-zudo-bump review and dry-run rules. Run `node scripts/agent-workflows/resolve-bumps.mjs --composite --json` once. This inventories both npm lock roots, captures npm audit --json per root and includes the local first-party plan once. Do not run another resolver. Distinguish transport, auth and malformed reports from advisories. Review affected paths, published remediation versions and patch/minor candidates together. Hold unrelated majors and unresolved transitive fixes for review. Preserve exceptions. Never force audit fixes, suppress advisories, relax policy, add blanket overrides or use npm in pnpm projects.

With explicit approval use --apply <plan-id> for the combined edits. Follow l-zudo-bump consumer, install and test steps once per affected root. Repeat npm audit --json in each root and compare counts, IDs, paths and fixes with baseline. Report outstanding risks and failures separately. No release.

A peer conflict blocks the entire apply. Agree on a compatible version or tested peer range change with the owner, or defer the update. Review the revised plan ID before applying. Never widen a peer silently.
