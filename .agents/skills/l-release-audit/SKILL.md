---
name: l-release-audit
description: Read-only audit of a proposed or delivered planner release.
disable-model-invocation: true
---

# l-release-audit

Accept a PR, SHA or version. Use only read operations. Resolve exact base, frozen develop, candidate and last verified delivery for each package, GitHub release and site. Compare trees, packaged file lists, PRs and release notes, including bot changes. Report missing evidence when unavailable.

Return one row per affected behavior or destination with diff links, user impact, compatibility, evidence, gap, proposed correction and skip reason where irrelevant. Check exports, defaults, schemas and migrations, UI, CLI, README, examples, initializer templates and skills, demo, English and Japanese guides and links. Compare both MDX changelogs in order with each package CHANGELOG and generated English release notes per l-release sections 3–4. Verify both versions, runtime pin, demo and lock. Check review, CI and delivery against the exact candidate. Do this before edits and again on the final diff. Never change files, claim, dispatch or approve.
