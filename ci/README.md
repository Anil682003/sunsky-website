# Continuous integration (prepared, not active)

`github-workflows/ci.yml` is a GitHub Actions workflow for this repository (sunsky-website). It is
kept **outside** `.github/workflows` on purpose: GitHub only runs workflows from that folder,
so nothing runs until SUNSKY decides to activate it.

## What it does

It runs on every pull request to `master`, every push to `master`, and on demand
(Actions tab, "Run workflow"):

- **Tests and build**: `npm ci`, `npm test` (Vitest), `npm run build` (Vite; uses the tracked `.env` / `.env.production`, nothing is deployed).
- **Lint (non-blocking)**: `npm run lint`. About 115 ESLint errors exist today (Dec 2026), so the job may fail without blocking. When the baseline is zero, remove `continue-on-error` and add it to the required checks.
- **npm audit (report only)**: `npm audit --omit=dev`, written to the run summary. Never blocks.

Properties:

- `permissions: contents: read` (the token can only read the code) and
  `persist-credentials: false` on checkout.
- No secrets are used or needed. Nothing is built for, or deployed to, any server.
- Only two actions, both from GitHub itself: `actions/checkout` and `actions/setup-node`.
- Node comes from `.nvmrc` (24, the production version).
- `concurrency` cancels an older run of the same branch or pull request; every job has a
  `timeout-minutes`.

## How SUNSKY activates it

1. Review `github-workflows/ci.yml` and approve it.
2. Pin the two actions to full commit SHAs (supply-chain hardening; the file marks the places
   with `TODO(SUNSKY)`). Take the SHA of the current release tag from
   https://github.com/actions/checkout/releases and https://github.com/actions/setup-node/releases,
   and keep the version as a comment:
   `uses: actions/checkout@<40-character sha> # v4.x.y`.
3. Move the file: `git mv ci/github-workflows/ci.yml .github/workflows/ci.yml`, commit, and
   open a pull request. The workflow runs on that pull request for the first time; check it
   is green.
4. Merge it. Then, in GitHub: Settings > Branches (or Rules > Rulesets) for `master`:
   - require a pull request before merging (at least one approval);
   - require status checks to pass, and select: **Tests and build**
     (the check names appear in the list after the first run);
   - require branches to be up to date before merging;
   - block force pushes and deletion of `master`.
   Do not select the report-only jobs (npm audit, lint) as required.
5. Optional: Settings > Actions > General: "Allow select actions" with only
   `actions/checkout` and `actions/setup-node`; workflow permissions "Read repository
   contents".

Releases are still deployed by hand with `scripts/deploy/deploy.ps1` on the server; see
`docs/handover/14-release-and-rollback.md` in the sunsky-admin repository. CI is the gate a
commit passes before it may be tagged for release.
