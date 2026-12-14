---
name: git-commit
description: >-
  Commits Git changes with standards-compliant messages (Conventional Commits,
  atomic commits, repository-matched style) while filtering out stray, junk,
  or sensitive files such as leftover .zip archives, extracted folders, build
  artifacts, OS junk, and secrets. Use whenever the user asks to commit recent
  Git changes, stage and commit work cleanly, or exclude leftover non-project
  files before committing.
---

# Standards-Compliant Git Commit Skill

Create clean, atomic, well-documented Git commits while keeping leftover archives, extracted folders, scratch outputs, build artifacts, and secrets out of version control.

---

## Core Invariants (Never Violate These)

1. **Never run `git add .` or `git add -A` blindly.** Always expand untracked directories (`-uall`) and stage approved files explicitly by path (`git add -- <path>...`).
2. **Never delete untracked files or folders without explicit user confirmation.** Exclude stray files from staging and report them cleanly.
3. **Never commit secrets or unmerged conflicts.** Stop immediately if `.env` credentials, private keys, API tokens, or merge conflicts are detected.
4. **Never pass `--no-verify` or run `git push`** unless the user explicitly asks.
5. **Respect pre-staged work.** If the index already contains staged changes (`git diff --cached`), verify them first and do not silently mix unrelated unstaged files into the commit.

---

## Standard Workflow

### Step 1: Preflight Inspection
Run the zero-dependency analyzer from the repository root (pass `--json` if structured output helps):
```bash
node ./scripts/inspect_changes.mjs --cwd <repo_root>
```
*(Adjust the script path relative to this skill's directory. If Node.js >= 18 is unavailable, run `git -c core.quotepath=false status --porcelain=v1 -z -uall`, `git log -n 15 --format=%s`, and `git diff --stat` manually.)*

Check for hard blockers first:
- Unresolved merge/rebase/cherry-pick conflicts (`UNMERGED_CONFLICT` or `MERGE_HEAD` / `REBASE_HEAD` with conflicts) -> **stop and report**.
- Diff secret alerts (`DIFF_PRIVATE_KEY`, `DIFF_AWS_ACCESS_KEY`, `DIFF_GITHUB_TOKEN`, etc.) -> **stop and report**.

### Step 2: Classify Files & Filter Out Stray / Junk Artifacts
Apply [references/junk-and-safety-rules.md](./references/junk-and-safety-rules.md) to every item in the preflight report:

1. **`EXCLUDE` (Do NOT stage):**
   - Archives (`*.zip`, `*.tar.gz`, `*.rar`, `*.7z`, etc.) and any untracked extracted folder matching an archive's name.
   - Nested `.git/` directories, scratch folders (`tmp/`, `scratch/`, `backup/`, `dumps/`), duplicate/copy files (`* - Copy*`, `*(1).*`, `*.bak`, `*.tmp`).
   - Dependencies, virtual environments, build outputs (`node_modules/`, `.venv/`, `__pycache__/`, `dist/`, `build/`, `coverage/`).
   - OS/IDE artifacts (`.DS_Store`, `Thumbs.db`, `desktop.ini`, untracked `.idea/` or `.vscode/`).
   - Credential/env files (`.env`, `*.pem`, `*.key`, `*credentials*.json`).
2. **`REVIEW` (Ambiguous files/folders — ask before staging):**
   - Unreferenced generated docs/binaries (`*.docx`, `*.pdf`, `*.xlsx`), large files (`> 5 MB`), or suspicious untracked directories (`export*`, `output*`, `sample*`) not imported or referenced by project files.
   - Check whether each untracked top-level folder in the report genuinely belongs to the project. If uncertain, **ask the user** before staging.
3. **`INCLUDE` (Project changes):**
   - If zero valid project changes remain after filtering, **stop** and report what was skipped—do not force an empty commit.

### Step 3: Read the Diff & Check Atomicity
Inspect the actual changes of all `INCLUDE` files before drafting the message:
```bash
git diff --cached
git diff -- <include_paths>
```
(For new untracked files, read the relevant files or headers directly so you understand *what* and *why*.)

- Flag any leftover debug code (`debugger;`, `breakpoint()`, stray debug prints) for cleanup before staging.
- **Atomic check:** If `INCLUDE` files represent **multiple unrelated logical changes** (e.g., an auth bug fix + an unrelated doc rewrite), group them into separate atomic commits (or confirm the split with the user).

### Step 4: Craft Message, Stage Explicitly & Commit
Follow [references/commit-standards.md](./references/commit-standards.md):
- **Match repo convention first** (from `git log` / `commitlint` / `.gitmessage`); otherwise use **Conventional Commits v1.0.0** (`<type>(<scope>): <imperative subject>`).
- Keep the subject imperative, concise (`<= 50` chars target, `<= 72` max), lowercase after `: `, and without a trailing period.
- Add a body wrapped at 72 chars explaining **what** changed and **why** whenever the change is non-trivial.

Stage **only** the approved paths and verify the index before committing:
```bash
git add -- <approved_path_1> <approved_path_2>
git diff --cached --stat
```
Commit safely using `git commit -F -` (or a temporary UTF-8 message file on Windows PowerShell, deleted immediately afterward) so quotes, `$vars`, and backticks never break shell parsing. If a `pre-commit` or `commit-msg` hook fails, fix the issue and retry cleanly.

### Step 5: Post-Commit Verification & Summary
Verify the repository state after committing:
```bash
git show --stat HEAD
git -c core.quotepath=false status -s
```
Report concisely to the user:
1. **Commit created:** Branch, short hash, and exact commit message.
2. **Committed files:** Summary from `git show --stat HEAD`.
3. **Excluded / leftover files:** List every excluded junk/stray/sensitive file with its reason, and suggest `.gitignore` rules (or ask before deleting leftover archives/folders) when recurring patterns are missing from `.gitignore`.
