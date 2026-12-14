# git-commit — Standards-Compliant Git Commit Skill with Stray/Junk Filtering

A zero-dependency Agent Skill (plus standalone Node.js `>= 18` preflight analyzer) for creating clean, atomic, standards-compliant Git commits while automatically keeping leftover `.zip` archives, extracted folders, scratch outputs, build caches, OS junk, and secrets out of version control.

---

## Key Capabilities

- **Zero Blind Staging (`git add .` / `-A` Forbidden):**
  - Expands every untracked directory (`git status --porcelain=v1 -z -uall`) with UTF-8 safe paths (`core.quotepath=false`) and stages only explicitly approved files (`git add -- <path>...`).
- **Smart Stray, Archive & Extracted-Folder Detection:**
  - Automatically excludes archives (`*.zip`, `*.tar.gz`, `*.rar`, `*.7z`), **extracted folders matching an archive stem** (`release.zip` + `release/`), nested `.git/` repositories, duplicate copies (`* - Copy*`, `*(1).*`), scratch/log directories, dependencies/build artifacts (`node_modules/`, `.venv/`, `dist/`, `build/`), and OS/IDE clutter (`.DS_Store`, `Thumbs.db`).
  - Never auto-deletes untracked user files; excludes them safely, asks before staging ambiguous outputs (`*.docx`, `*.pdf`, large binaries `> 5 MB`), and suggests `.gitignore` rules.
- **Pre-Commit Security & Conflict Gate:**
  - Blocks commits if unmerged conflicts exist, excludes `.env` / private keys / credential files (while allowing `.env.example`), and scans added diff lines for leaked API keys, tokens, private keys, and leftover `debugger;` / `breakpoint()` statements.
- **Standards-Compliant, Atomic Commit Messages:**
  - Respects repository history and tooling (`git log`, `commitlint`, `.gitmessage`, `husky`) first; defaults to **Conventional Commits v1.0.0** + **Chris Beams' 7 Rules** (`<= 50–72` char imperative subject, no trailing period, `what` & `why` body wrapped at 72 chars).
  - Splits unrelated logical changes into clean **atomic commits** and avoids shell-escaping bugs on multi-line messages.

---

## Repository Structure

```text
.
├── SKILL.md                           # Skill entry point, invariants & 5-step workflow
├── references/
│   ├── commit-standards.md            # Conventional Commits v1.0.0, 7 rules & atomic splitting
│   └── junk-and-safety-rules.md       # Stray/archive/extracted-dir rules & secret guardrails
├── scripts/
│   └── inspect_changes.mjs            # Zero-dependency Node.js (>= 18) preflight analyzer
├── .gitignore
├── LICENSE
└── README.md
```

---

## Installation

### Option 1: Install Globally in Antigravity (Recommended — All Projects)
Clone directly into your global Antigravity skills folder:
```bash
# macOS / Linux
git clone https://github.com/mohammadreisizade/git-commit-skill.git ~/.gemini/config/skills/git-commit

# Windows (PowerShell)
git clone https://github.com/mohammadreisizade/git-commit-skill.git "$env:USERPROFILE\.gemini\config\skills\git-commit"
```

### Option 2: Install Per-Project (Shared with Team)
Clone into your project's `.agents/skills/` folder:
```bash
git clone https://github.com/mohammadreisizade/git-commit-skill.git .agents/skills/git-commit
```

---

## Standalone CLI Usage (Node.js ≥ 18, Zero Dependencies)

Run the preflight analyzer on any repository before committing:
```bash
node scripts/inspect_changes.mjs --cwd /path/to/repo
```

Optional flags:
- `--json` — Machine-readable JSON report
- `--max-mb <num>` — Custom large-file threshold in MB (default: `5`)

---

## Quick Trigger Prompts

| Mode | Prompt | Notes |
| :--- | :--- | :--- |
| **Short Phrase** | `clean git commit` | Activates the full filtering + standard commit workflow |
| **Acronym** | `cgc` | First letters of **C**lean **G**it **C**ommit |
| **Persian** | `کامیت تمیز گیت` | معادل کوتاه فارسی برای فعال‌سازی اسکیل |

---

## معرفی کوتاه (فارسی)

اسکیل **`git-commit`** برای ثبت استاندارد و ایمن کامیت‌های گیت طراحی شده است. این اسکیل قبل از هر کامیتی، تمام فایل‌ها و پوشه‌های تغییریافته را با اسکریپت [inspect_changes.mjs](./scripts/inspect_changes.mjs) بررسی می‌کند تا فایل‌های اضافی و جا مانده (مانند آرشیوهای `.zip`، فولدرهای اکسترکت‌شده، پوشه‌های `node_modules`/`dist` و فایل‌های حساس `.env`) ناخواسته وارد تاریخچه گیت نشوند، تغییرات نامرتبط را به کامیت‌های مستقل (Atomic) تقسیم کند و پیام کامیت را مطابق استاندارد Conventional Commits و قواعد مخزن بنویسد.

---

## License

MIT — see [LICENSE](./LICENSE).
