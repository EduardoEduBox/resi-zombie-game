---
name: pull-request
description: Commits a finished change, pushes it and opens a pull request to main for the owner to review. Use as soon as a change to the repository is finished, without asking first.
---

# Open a pull request

Do these steps without asking for permission. Only the merge belongs to the owner.

1. If players can notice the change, use the `changelog-version` skill first, unless this branch
   already raised the version for it.
2. On `main`, create a branch: `feat/short-description`, `fix/short-description` and so on.
   On any other branch, stay there if it is about the same change.
3. Commit only the files of this change, as `feat: short description` or `fix: short description`.
   The version goes in its own commit: `chore: raise the version to X.Y.Z`.
4. Run `npm run typecheck`, `npm test` and `npm run build && npm run build:server`. Fix what fails.
5. Push, then open the pull request to `main` with `gh pr create`. If the branch already has an open
   one, update its description instead. The title is like the commit's. The description says what
   changed, which checks ran and what was not tried. If the pull request is different for the main author (https://github.com/almeidiano), create a pull request across forks so that he can review it.
6. Give the owner the link and ask for a review. Never merge it.

If the owner asks for changes during the review, commit and push them to the same branch.

Do not create a tag or a release, and do not wait for the merge. `.github/workflows/release.yml`
releases the version after the merge, with its entry in `CHANGELOG.md` as the description.

Do not mention that merging restarts the server: the owner knows.
