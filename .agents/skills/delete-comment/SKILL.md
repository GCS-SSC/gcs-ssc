---
name: delete-comment
description: Audit GCS-SSC host comments, record decisions and follow-ups, and tighten the lint baseline when invoked with /delete-comment.
---

# Delete comment

1. Limit source edits to `app/`, `server/`, `shared/`, and `i18n/`. Within those directories, use the requested files or diff. If scope is omitted, use the current working-tree diff against HEAD, including staged changes and relevant untracked source. An empty diff does not imply a repository-wide sweep. Follow the host bootstrap and read the owning architecture contract before judging comments that assert a constraint. Inspect the cited code, callers, tests, and tool configuration as applicable.
2. Run `bun run comments:inventory` and review the selected comments. Record one disposition per comment with its path and original line. See [the inventory and baseline contract](../../../tooling/gcs-ssc/architecture/tooling.md#host-comment-inventory).

   | Comment | Action |
   | --- | --- |
   | Tautology | Delete narration, section banners, and documentation already expressed by the code or types. |
   | Stale | Confirm the referenced code or constraint no longer applies, then delete the comment. |
   | Excuse | File or reuse a local ticket using the [issue tracker conventions](../../../tooling/gcs-ssc/architecture/engineering-rules.md#issue-tracker). Record the source location, implementation problem, and a verifiable completion condition, then delete the comment. |
   | Decision Record | Capture the verified rationale in a new or existing ADR. Follow the [domain documentation conventions](../../../tooling/gcs-ssc/architecture/engineering-rules.md#domain-docs) and link the ADR from the owning architecture document or index before deleting the comment. Flag conflicting decisions. |

   Preserve tool-consumed directives and legal notices with their required placement. If a batch is too large to finish, leave unreviewed comments in the baseline and report that remainder separately from reviewed comments.

3. Run `bun run comments:prune` followed by `bun run lint:comments`. Confirm that an added ordinary comment fails and that required directives still pass.
4. Compare executable tokens or compiler output before and after edits. Run host lint, verify ADR and ticket references, and report dispositions, remaining comments, and comment-only lines removed.
