---
name: l-release-recover
description: Resume an interrupted authorized round by PR, run or version.
disable-model-invocation: true
---

# l-release-recover

Read l-release and l-release-audit. Reconstruct the single claim and ledger from remote branches, PR parents, reviews, CI, release job steps and artifacts, tag target, notes, npm versions, latest, verified provenance, site deploy steps and sync ancestry. Preserve original SHA, version, target set, owner, --confirm and authorization. Stop on missing access, contested ownership, mismatch or ambiguous prior submission. Never move tags, unpublish or resend a completed package.

Resume only incomplete steps. Retry transient checks once at unchanged inputs after reading logs. Re-query unknown registry status once then park. For confirmation timeout after submission, verify remote facts first. A failed publish job cannot retry submission in place. Only after evidence that every missing package was never submitted (e.g. the log ends before its Submitting line and the previous step failed), dispatch on the same accepted SHA with remaining=both or remaining=create as appropriate. Before treating the runtime as complete or recommending initializer publication, require registry.mjs verifyProvenance to succeed for the original tarball integrity and SHA, including Sigstore signature, transparency log, issuer and exact main workflow identity. Apply the same check to the initializer. Missing verification or unavailable trust material blocks recovery. Use remaining=metadata when both are verified and only confirmation or metadata is pending. Stop on any artifact mismatch. If only metadata failed, rerun only the failed GitHub job. Verify any existing tag SHA and release body first. Report wrong notes to the owner. If only sync failed, retry only the sync PR.

Source changes require new tests and reviewed approval, on the same PR before merge or a corrective PR afterwards. Reuse the version only before any submission. After publication request a separately approved next patch. On abandonment propose a PR restoring Unreleased. Complete l-release verification, ledger and sync and report each remaining hold.
