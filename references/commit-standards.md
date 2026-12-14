# Git Commit Standards & Message Guidelines

Follow this specification whenever crafting commit messages and deciding commit boundaries.

---

## 1. Convention Priority (Match the Repo First)

Before writing a commit message, inspect the repository's existing history and tooling:
1. Check `git log -n 15 --format=%s`.
2. Check for config files: `.commitlintrc*`, `commitlint.config.*`, `.gitmessage`, `cz.toml`, `.czrc`, `package.json` (`commitlint` / `commitizen` / `husky`).
3. **If the repo enforces or consistently uses a specific format** (e.g., Jira keys `PROJ-123: ...`, Gitmoji, or Persian subjects), follow the repository's convention.
4. **Otherwise (the default standard):** Use **Conventional Commits v1.0.0** combined with **Chris Beams' 7 Rules**.

---

## 2. Conventional Commits v1.0.0 Format

```text
<type>[optional (<scope>)][!]: <short imperative description>

[optional body: explain WHAT changed and WHY, wrapped at 72 chars]

[optional footer(s): BREAKING CHANGE: ..., Refs: #123, Fixes #456]
```

### Standard Types

| Type | When to Use | Example |
| :--- | :--- | :--- |
| `feat` | A new feature, capability, or user-facing behavior | `feat(auth): add refresh token rotation` |
| `fix` | A bug fix or unintended behavior correction | `fix(parser): handle empty trailing delimiter` |
| `refactor` | Code restructuring with no behavior change and no bug fix | `refactor(api): extract shared validation helper` |
| `perf` | Performance optimization (latency, memory, query count) | `perf(search): index user lookup by email hash` |
| `docs` | Documentation only (`README`, `SKILL.md`, comments, guides) | `docs(word-docx): document landscape table options` |
| `style` | Formatting, whitespace, linting style (no logic change) | `style(ui): normalize indentation with prettier` |
| `test` | Adding missing tests or fixing existing tests | `test(billing): cover prorated upgrade edge case` |
| `build` | Build system, bundler, Dockerfile, or dependency updates | `build(deps): upgrade typescript to 5.7` |
| `ci` | CI/CD pipelines, GitHub Actions, GitLab CI, pre-commit config | `ci: cache node_modules in test workflow` |
| `chore` | Maintenance, `.gitignore`, tooling, scripts not affecting src/test | `chore: ignore exported archive artifacts` |
| `revert` | Reverts a previous commit (include `Refs: <hash>` in body/footer) | `revert: revert "feat(auth): add SSO login"` |

### Scope Rules
- Keep scopes short, lowercase, and noun-based matching the module, directory, or domain (e.g., `auth`, `cli`, `db`, `docx`, `ui`, `deps`).
- Omit the scope if a change legitimately spans the entire repository (`chore: update root gitignore`).
- Never invent multi-word or noisy scopes (`fix(the-user-login-button-bug): ...`).

### Breaking Changes
- Append `!` right before `:` (`feat(api)!: require bearer token on /v2/users`).
- Add a `BREAKING CHANGE: <migration note>` footer explaining what broke and how callers migrate.

---

## 3. Subject & Body Craftsmanship (Chris Beams' 7 Rules)

1. **Blank line** between subject and body.
2. **Subject length:** Aim for **<= 50 characters**; hard ceiling **72 characters** (including `<type>(<scope>): `).
3. **No trailing period** on the subject line.
4. **Imperative mood** in the subject: read it as *"If applied, this commit will `<description>`"* -> `add`, `fix`, `remove`, `prevent`, `support` (NOT `added`, `fixes`, `removing`, `updated`).
5. **Capitalization:** Lowercase the first word after `type(scope): ` (unless it is a proper noun/acronym like `JWT`, `OOXML`, `README`). For non-conventional repos, capitalize the first word.
6. **Wrap body lines at 72 characters** for clean `git log` / terminal / GitHub rendering.
7. **Explain WHAT and WHY, not line-by-line HOW:**
   - Bad: `changed line 42 in auth.ts to check null`
   - Good:
     ```text
     fix(auth): prevent crash when session cookie is missing

     Unauthenticated requests to /profile previously threw a TypeError
     because req.cookies.session was dereferenced before validation.
     Return 401 early when the cookie is absent.
     ```

### Anti-Patterns to Avoid
- Vague subjects: `fix bug`, `update files`, `wip`, `changes`, `misc`, `final`, `test`.
- Describing only filenames: `update index.ts and utils.ts`.
- Repeating the diff without explaining intent.
- Cramming unrelated changes into one commit just to clear `git status`.

---

## 4. Atomic Commit Rules (When to Split)

One commit = **one cohesive, self-contained logical change** that leaves the repository in a working, buildable/testable state.

Split changes into multiple sequential commits when:
- **Unrelated features/fixes** sit together (e.g., a bug fix in `auth/` + a new skill or documentation update).
- **Formatting/refactor noise** obscures a small functional fix — commit the refactor/style change separately from the behavioral fix so `git blame` and `git bisect` stay clean.
- **Tooling / `.gitignore` / dependency bumps** are mixed with feature code.

Do **not** over-split a single logical feature into tiny broken pieces (e.g., splitting a function from its unit test when both implement one task—keep implementation + its test together).

---

## 5. Safe Multi-Line Commit Execution

To prevent shell escaping bugs (especially `$variables`, backticks, quotes, or newlines in PowerShell/bash):
- **Single-line commit:**
  `git commit -m 'feat(scope): short imperative description'` (prefer single quotes in PowerShell/bash if no apostrophes).
- **Multi-line commit (Recommended):** Write the message to a temporary file or pass via stdin:
  ```bash
  git commit -F - <<'EOF'
  feat(scope): short imperative description

  Explain why this change is needed and any key trade-offs.
  EOF
  ```
  On Windows PowerShell, pass multiple `-m` flags with single quotes or write a UTF-8 no-BOM temp message file and run `git commit -F <msg_file>` (then delete `<msg_file>` immediately after).
