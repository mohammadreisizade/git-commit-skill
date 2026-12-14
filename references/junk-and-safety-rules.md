# Junk, Stray File & Security Exclusion Rules

Never run `git add .` or `git add -A` blindly. Always inspect every modified and untracked path—expanding untracked directories (`-uall`)—and classify each file before staging.

---

## 1. Hard-Exclude Categories (Never Stage Automatically)

### A. Archives & Compressed Packages
Files left over from manual backups, exports, skill packaging, or downloads:
- `*.zip`, `*.tar`, `*.tar.gz`, `*.tgz`, `*.tar.bz2`, `*.tar.xz`, `*.rar`, `*.7z`, `*.gz`, `*.bz2`, `*.xz`, `*.iso`

### B. Extracted Archive Folders & Leftover Scratch Directories
A common mistake is extracting a `.zip` / `.tar.gz` to inspect or test it, or creating a temporary export folder, and leaving it inside the repo:
- **Paired archive + folder:** If `<name>.zip` (or `.rar`/`.7z`/`.tar.gz`) and a directory `<name>/` (or `<name>-copy/`, `<name>_extracted/`) both exist untracked, **exclude both**.
- **Nested `.git` repositories:** An untracked directory containing its own `.git/` folder (from a nested clone or extracted repo). Staging it creates a broken gitlink/submodule entry—always exclude.
- **Scratch / temp / dump folders:** `tmp/`, `temp/`, `scratch/`, `backup/`, `backups/`, `old/`, `export/`, `exports/`, `output/`, `outputs/`, `logs/`, `dump/`, `dumps/`, `New folder*/`, `Untitled*/`.
- **Copy / duplicate artifacts:** `* - Copy*`, `* Copy*`, `*(1).*`, `*(2).*`, `*.bak`, `*.old`, `*.orig`, `*.tmp`, `*.temp`, `*.swp`, `*.swo`, `*~`.

### C. Dependencies, Virtual Environments & Build Caches
- `node_modules/`, `bower_components/`, `vendor/`
- `.venv/`, `venv/`, `env/`, `__pycache__/`, `*.pyc`, `*.pyo`, `.pytest_cache/`, `.mypy_cache/`, `.ruff_cache/`, `.tox/`
- `dist/`, `build/`, `out/`, `target/`, `coverage/`, `.nyc_output/`, `.next/`, `.nuxt/`, `.svelte-kit/`, `.turbo/`, `.parcel-cache/`, `*.tsbuildinfo`

### D. OS & Local IDE Artifacts
- `.DS_Store`, `Thumbs.db`, `desktop.ini`, `ehthumbs.db`, `*.lnk`
- `*.suo`, `*.user`, `*.sln.docstates`
- `.idea/`, `.vscode/` (exclude if untracked AND not already part of the repo's tracked config; if `.vscode/extensions.json` or `settings.json` is already tracked, inspect edits normally).

### E. Secrets, Credentials & Local Environment Files (Security Gate)
- **Files:** `.env`, `.env.local`, `.env.*.local`, `.env.production`, `.env.development` (keep `.env.example` / `.env.sample` / `.env.template` if non-secret), `*.pem`, `*.key`, `*.p12`, `*.pfx`, `*.jks`, `*.keystore`, `id_rsa*`, `id_ed25519*`, `*credentials*.json`, `*service-account*.json`, `.npmrc`, `.pypirc`, `.netrc`.
- **Diff content patterns:** Before committing, scan added lines (`+`) for:
  - Private key blocks (`-----BEGIN ... PRIVATE KEY-----`)
  - Cloud/API tokens (`AKIA...`, `ghp_...`, `github_pat_...`, `sk_live_...`, `xoxb-...`, `AIza...`)
  - Hardcoded non-placeholder passwords, connection strings with passwords, or bearer JWTs.

### F. Unreferenced Generated Documents & Large Binaries
- **Generated test artifacts:** Untracked `*.docx`, `*.pdf`, `*.xlsx`, `*.pptx`, `*.csv`, `*.png`, `*.mp4` whose names look like scratch outputs (`test*`, `sample*`, `output*`, `debug*`, `report*` not referenced by source code or docs).
- **Large files (`> 5 MB`):** Flag any file exceeding 5 MB unless the repository uses Git LFS (`.gitattributes` with `filter=lfs`) or the file is an explicitly intended release asset.

---

## 2. How to Handle Ambiguous Files (Ask, Don't Guess)

If an untracked file or directory is **not clearly junk** and **not clearly part of the current task** (for example: a new utility folder with `.js` files not imported anywhere, a `.docx` asset in a docs folder, or a `.vscode/launch.json` edit):
1. Do **NOT** delete it.
2. Do **NOT** stage it automatically.
3. Show the user the path, file count/size, and ask whether to:
   - **Include** it in this commit (or a separate commit),
   - **Leave it unstaged** (skip for now), or
   - **Add its pattern to `.gitignore`** (or let the user delete it).

---

## 3. `.gitignore` Best Practices

- Never silently edit `.gitignore` unless the user asks or it is clearly part of the cleanup task.
- When you exclude recurring junk (e.g., `*.zip`, `dist/`, `tmp/`, `.DS_Store`) that is currently untracked because `.gitignore` lacks the pattern, mention in your final summary:
  - Which files were left untracked, and
  - A concrete `.gitignore` snippet the user can add if they want Git to ignore them permanently.
