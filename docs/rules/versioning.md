# Versioning & Git Flow

> Proposed replacement for `versioning.md` (to be applied with `git mv` in the first monorepo task, commit `docs(EOB-xxx): ...`).

Work is tracked in Linear and delivered through three levels of branches. Every branch and commit carries the Linear issue ID, which also lets the GitHub-Linear integration move the cards automatically.

## Branches

- **Main Branch**: `main` is the production-ready source of truth. It must always be stable.
- **Naming Pattern**: `<type>/<ID>-<short-description>` in **kebab-case**, where `<type>` is one of `feat`, `fix`, `hotfix`, `chore`, `docs`, `refactor`, `test`, `ci`, `perf`, `build`, `style` or `revert`, and `<ID>` is the Linear issue ID (e.g. `feat/EOB-210-monorepo`, `fix/EOB-250-origin-lockdown`, `hotfix/EOB-194-security`).
- **Type** follows the nature of the work, not the Linear level.
- **Levels** (kept by the delivery scripts, not part of the name):
  - **Feature branch**: created from `main` when a Linear `[FEATURE]` starts.
  - **Story branch**: created from its feature branch when a `[STORY]` starts.
  - **Task branch**: created from its story branch for a `[TASK]`; **local only** (a git worktree), never pushed and never gets a PR. It is merged into the story branch and deleted.
- Branches created before this rule (`feature/…`, `story/…`, `task/…`) are left as they are.
- Always create branches with the delivery scripts (`start-feature`, `start-story`, `start-task`); a hook rejects names outside this pattern.

## Commit Messages

We follow [Conventional Commits](https://www.conventionalcommits.org/).

### Rules:
- **Language**: English.
- **Casing**: lowercase description.
- **Mood**: imperative ("add", not "added" or "adds").
- **Scope**: the Linear ID of the task being worked on.

### Format:
`<type>(<ID>): description` (e.g. `feat(EOB-230): load career timeline from the api`)

Types: **feat**, **fix**, **docs**, **style**, **refactor**, **perf**, **test**, **build**, **ci**, **chore**, **revert**.

## Atomic Commits

Commits must be **atomic**: one unit of work that cannot be broken down further.

- **Focus**: one commit does one thing; do not mix a feature, a refactor and a style fix.
- **Integrity**: the project must stay buildable and tests must pass after every commit.
- **Reversibility**: any commit can be reverted without breaking unrelated logic.
- Check the item in the OpenSpec `tasks.md` in the commit that finishes the task.

## Pull Requests (PRs)

PRs exist at **two levels only**, never per task:

1. **Story -> feature branch**, when the story is finished (all tasks merged, CI and OpenSpec validation green).
2. **Feature -> `main`**, when all stories of the feature are done.

- **Review**: every PR is reviewed before merging (architecture, plus security when relevant).
- **Merge**: only the owner merges PRs; agents never do.
- **CI/CD**: merging is only allowed if the pipeline (audit, lint, tests, build) passes.
- **Cleanup**: delete the branch right after the merge.

## Workflow Summary

1. Start the feature, then the story, with the delivery scripts (they create `<type>/<ID>-<slug>` from the right base).
2. Develop each task on its own worktree branch with atomic Conventional Commits.
3. Merge the task branches into the story branch locally.
4. Open the story PR into the feature branch; after review, the owner merges and the OpenSpec change is archived.
5. When every story is done, open the feature PR into `main`; after review and the security check, the owner merges.
