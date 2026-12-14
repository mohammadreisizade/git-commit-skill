#!/usr/bin/env node
/**
 * inspect_changes.mjs — Zero-dependency Git working tree & diff preflight analyzer.
 *
 * Expands untracked directories (-uall), classifies files into include / review / exclude / blocker,
 * detects leftover archives & extracted archive folders, checks for secrets and large binaries,
 * and inspects repository commit conventions.
 *
 * Usage:
 *   node inspect_changes.mjs [--cwd <path>] [--max-mb <num>] [--json]
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

function parseArgs(argv) {
  const opts = { cwd: process.cwd(), maxMb: 5, json: false };
  for (let i = 2; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--json') opts.json = true;
    else if (arg === '--cwd' && argv[i + 1]) opts.cwd = path.resolve(argv[++i]);
    else if (arg === '--max-mb' && argv[i + 1]) {
      const n = Number(argv[++i]);
      if (!Number.isFinite(n) || n <= 0) throw new Error(`Invalid --max-mb value: ${argv[i]}`);
      opts.maxMb = n;
    } else if (arg === '-h' || arg === '--help') {
      console.log('Usage: node inspect_changes.mjs [--cwd <path>] [--max-mb <num>] [--json]');
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return opts;
}

function runGit(args, cwd, allowFail = false) {
  try {
    return execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      maxBuffer: 32 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (err) {
    if (allowFail) return null;
    const msg = err.stderr?.toString().trim() || err.message;
    throw new Error(`git ${args.join(' ')} failed: ${msg}`);
  }
}

function runGitBuffer(args, cwd) {
  return execFileSync('git', args, {
    cwd,
    maxBuffer: 32 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function existsSafe(p) {
  try {
    fs.accessSync(p);
    return true;
  } catch {
    return false;
  }
}

function getFileSize(fullPath) {
  try {
    const st = fs.statSync(fullPath);
    return st.isFile() ? st.size : 0;
  } catch {
    return 0;
  }
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function parsePorcelainZ(buf) {
  const tokens = [];
  let start = 0;
  for (let i = 0; i < buf.length; i++) {
    if (buf[i] === 0) {
      if (i > start) tokens.push(buf.slice(start, i).toString('utf8'));
      start = i + 1;
    }
  }
  const entries = [];
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.length < 4) continue;
    const x = tok[0];
    const y = tok[1];
    const filePath = tok.slice(3);
    let origPath = null;
    if ((x === 'R' || x === 'C') && i + 1 < tokens.length) {
      origPath = tokens[++i];
    }
    entries.push({ x, y, code: `${x}${y}`, path: filePath, origPath });
  }
  return entries;
}

const ARCHIVE_EXTS = ['.tar.gz', '.tar.bz2', '.tar.xz', '.zip', '.tar', '.tgz', '.gz', '.bz2', '.xz', '.rar', '.7z', '.iso'];
const BACKUP_EXTS = new Set(['.bak', '.old', '.orig', '.tmp', '.temp', '.swp', '.swo', '.dmp']);
const DEP_BUILD_DIRS = new Set([
  'node_modules', '.venv', 'venv', '__pycache__', '.pytest_cache', '.mypy_cache',
  '.ruff_cache', '.tox', 'dist', 'build', 'out', 'target', 'coverage',
  '.nyc_output', '.next', '.nuxt', '.svelte-kit', '.turbo', '.parcel-cache',
  '.cache', 'bower_components',
]);
const SCRATCH_DIRS = new Set(['tmp', 'temp', 'scratch', 'logs', 'dump', 'dumps', 'backup', 'backups']);
const OS_BASENAMES = new Set(['.ds_store', 'thumbs.db', 'desktop.ini', 'ehthumbs.db']);
const OS_EXTS = new Set(['.suo', '.user', '.lnk']);
const GENERATED_OFFICE_EXTS = new Set(['.docx', '.pdf', '.xlsx', '.pptx', '.sqlite', '.db']);

function getArchiveStem(filePath) {
  const lower = path.posix.basename(filePath).toLowerCase();
  for (const ext of ARCHIVE_EXTS) {
    if (lower.endsWith(ext)) {
      return path.posix.basename(filePath).slice(0, -ext.length);
    }
  }
  return null;
}

function isSecretFile(relPath) {
  const norm = relPath.replace(/\\/g, '/');
  const base = path.posix.basename(norm).toLowerCase();
  const ext = path.posix.extname(base);

  if (base === '.env' || base.startsWith('.env.')) {
    if (['.env.example', '.env.sample', '.env.template', '.env.dist'].includes(base)) return false;
    return true;
  }
  if (['.pem', '.key', '.p12', '.pfx', '.jks', '.keystore'].includes(ext)) return true;
  if (/^id_(rsa|dsa|ecdsa|ed25519)(\.pub)?$/.test(base) && !base.endsWith('.pub')) return true;
  if (['.npmrc', '.pypirc', '.netrc', '.htpasswd'].includes(base)) return true;
  if (/(credentials|service[-_]?account).*\.json$/i.test(base)) return true;
  if (/^secrets?\.(json|ya?ml|toml|ini|env)$/i.test(base)) return true;
  return false;
}

function isCopyFilename(base) {
  return (
    / - copy(\.[^.]+)?$/i.test(base) ||
    / copy(\s*\d+)?(\.[^.]+)?$/i.test(base) ||
    /\(\d+\)(\.[^.]+)?$/.test(base) ||
    /^(new folder|untitled|کپی|تست)/i.test(base) ||
    base.startsWith('~$') ||
    base.endsWith('~')
  );
}

function detectRepoConventions(repoRoot, hasHead) {
  const recentSubjects = [];
  if (hasHead) {
    const logOut = runGit(['log', '-n', '15', '--format=%s'], repoRoot, true);
    if (logOut) {
      for (const line of logOut.split(/\r?\n/)) {
        if (line.trim()) recentSubjects.push(line.trim());
      }
    }
  }

  const conventionalRe = /^(feat|fix|refactor|perf|docs|style|test|build|ci|chore|revert)(\(([a-z0-9._-]+)\))?!?:\s+.+/;
  let conventionalCount = 0;
  const scopes = new Map();
  for (const s of recentSubjects) {
    const m = s.match(conventionalRe);
    if (m) {
      conventionalCount++;
      if (m[3]) scopes.set(m[3], (scopes.get(m[3]) || 0) + 1);
    }
  }

  const configFiles = [];
  const candidates = [
    '.commitlintrc', '.commitlintrc.json', '.commitlintrc.js', '.commitlintrc.cjs',
    '.commitlintrc.yml', '.commitlintrc.yaml', 'commitlint.config.js', 'commitlint.config.cjs',
    'commitlint.config.mjs', '.gitmessage', '.czrc', 'cz.toml', '.pre-commit-config.yaml',
    '.husky/commit-msg', '.husky/pre-commit',
  ];
  for (const c of candidates) {
    if (existsSafe(path.join(repoRoot, c))) configFiles.push(c);
  }

  let pkgHints = [];
  const pkgPath = path.join(repoRoot, 'package.json');
  if (existsSafe(pkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
      const allDeps = { ...pkg.dependencies, ...pkg.devDependencies };
      for (const tool of ['husky', 'lint-staged', '@commitlint/cli', 'commitizen', 'eslint', 'prettier']) {
        if (allDeps[tool]) pkgHints.push(tool);
      }
    } catch {
      // ignore malformed package.json
    }
  }

  let detectedStyle = 'conventional-default';
  if (recentSubjects.length >= 3) {
    if (conventionalCount / recentSubjects.length >= 0.6) detectedStyle = 'conventional';
    else if (conventionalCount === 0) detectedStyle = 'repo-custom-freeform';
    else detectedStyle = 'mixed (prefer conventional)';
  }

  return {
    detectedStyle,
    recentCommitCount: recentSubjects.length,
    recentSubjects: recentSubjects.slice(0, 8),
    commonScopes: [...scopes.entries()].sort((a, b) => b[1] - a[1]).map(([s]) => s),
    configFiles,
    pkgHints,
  };
}

function scanDiffAlerts(repoRoot, hasHead) {
  const alerts = [];
  const secretPatterns = [
    { name: 'PRIVATE_KEY', re: /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----/ },
    { name: 'AWS_ACCESS_KEY', re: /\bAKIA[0-9A-Z]{16}\b/ },
    { name: 'GITHUB_TOKEN', re: /\b(?:gh[pous]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/ },
    { name: 'STRIPE_LIVE_KEY', re: /\bsk_live_[0-9a-zA-Z]{16,}\b/ },
    { name: 'SLACK_TOKEN', re: /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/ },
    { name: 'GOOGLE_API_KEY', re: /\bAIza[0-9A-Za-z_-]{35}\b/ },
    {
      name: 'HARDCODED_SECRET_ASSIGNMENT',
      re: /\b(?:api_?key|secret_?key|access_?token|auth_?token|private_?key|db_?password)\b\s*[:=]\s*['"](?!your[-_ ]|example|placeholder|dummy|test|xxx|<)[A-Za-z0-9+/=_-]{16,}['"]/i,
    },
  ];
  const debugPatterns = [
    { name: 'DEBUGGER_STATEMENT', re: /\bdebugger\s*;?/ },
    { name: 'PYTHON_BREAKPOINT', re: /\b(?:pdb\.set_trace|breakpoint)\s*\(/ },
  ];

  const diffCommands = hasHead
    ? [['diff', '--cached', '-U0', '--no-color'], ['diff', '-U0', '--no-color']]
    : [['diff', '--cached', '-U0', '--no-color']];

  for (const args of diffCommands) {
    const scope = args.includes('--cached') ? 'staged' : 'unstaged';
    const raw = runGit(args, repoRoot, true);
    if (!raw) continue;

    let currentFile = null;
    for (const line of raw.split(/\r?\n/)) {
      if (line.startsWith('+++ b/')) {
        currentFile = line.slice(6);
        continue;
      }
      if (!line.startsWith('+') || line.startsWith('+++')) continue;
      const added = line.slice(1);
      if (currentFile && currentFile.endsWith('inspect_changes.mjs')) continue;

      for (const pat of secretPatterns) {
        if (pat.re.test(added)) {
          alerts.push({ severity: 'high', type: pat.name, scope, file: currentFile, sample: added.trim().slice(0, 100) });
        }
      }
      for (const pat of debugPatterns) {
        if (pat.re.test(added)) {
          alerts.push({ severity: 'medium', type: pat.name, scope, file: currentFile, sample: added.trim().slice(0, 100) });
        }
      }
    }
  }
  return alerts;
}

function isLfsTracked(repoRoot, relPath) {
  const out = runGit(['check-attr', 'filter', '--', relPath], repoRoot, true);
  return Boolean(out && out.includes('filter: lfs'));
}

function hasTrackedFilesUnder(repoRoot, dirRel) {
  const out = runGit(['ls-files', '--', dirRel], repoRoot, true);
  return Boolean(out && out.trim().length > 0);
}

function main() {
  const opts = parseArgs(process.argv);
  const repoRootRaw = runGit(['rev-parse', '--show-toplevel'], opts.cwd, true);
  if (!repoRootRaw) {
    console.error('Error: Not inside a Git repository.');
    process.exit(2);
  }
  const repoRoot = path.resolve(repoRootRaw.trim());
  const gitDirRaw = runGit(['rev-parse', '--git-dir'], repoRoot).trim();
  const gitDir = path.isAbsolute(gitDirRaw) ? gitDirRaw : path.join(repoRoot, gitDirRaw);

  const hasHead = runGit(['rev-parse', '--verify', 'HEAD'], repoRoot, true) !== null;
  const branchRaw = runGit(['branch', '--show-current'], repoRoot, true)?.trim() || '';
  const branch = branchRaw || (hasHead ? 'HEAD (detached)' : 'HEAD (unborn initial branch)');

  const inProgress = [];
  if (existsSafe(path.join(gitDir, 'MERGE_HEAD'))) inProgress.push('MERGE');
  if (existsSafe(path.join(gitDir, 'REBASE_HEAD')) || existsSafe(path.join(gitDir, 'rebase-merge')) || existsSafe(path.join(gitDir, 'rebase-apply'))) {
    inProgress.push('REBASE');
  }
  if (existsSafe(path.join(gitDir, 'CHERRY_PICK_HEAD'))) inProgress.push('CHERRY_PICK');
  if (existsSafe(path.join(gitDir, 'BISECT_LOG'))) inProgress.push('BISECT');

  const statusBuf = runGitBuffer(['-c', 'core.quotepath=false', 'status', '--porcelain=v1', '-z', '-uall'], repoRoot);
  const rawEntries = parsePorcelainZ(statusBuf);

  // Collect untracked archive stems to spot extracted archive directories
  const untrackedArchiveStems = new Set();
  for (const e of rawEntries) {
    if (e.code === '??' && !e.path.endsWith('/')) {
      const stem = getArchiveStem(e.path);
      if (stem && stem.length >= 2) untrackedArchiveStems.add(stem.toLowerCase());
    }
  }

  const vscodeHasTracked = hasTrackedFilesUnder(repoRoot, '.vscode');
  const maxBytes = opts.maxMb * 1024 * 1024;

  const buckets = { blocker: [], exclude: [], review: [], include: [] };
  const untrackedDirs = new Map();
  const gitignoreSuggestions = new Set();

  for (const e of rawEntries) {
    const normPath = e.path.replace(/\\/g, '/');
    const isUntracked = e.code === '??';
    const isDeleted = e.x === 'D' || e.y === 'D';
    const isUnmerged =
      e.x === 'U' || e.y === 'U' || e.code === 'AA' || e.code === 'DD';
    const fullPath = path.join(repoRoot, e.path);
    const sizeBytes = isDeleted || normPath.endsWith('/') ? 0 : getFileSize(fullPath);

    const record = {
      path: normPath,
      ...(e.origPath ? { origPath: e.origPath.replace(/\\/g, '/') } : {}),
      status: e.code,
      staged: e.x !== ' ' && e.x !== '?',
      unstaged: e.y !== ' ' && e.y !== '?',
      untracked: isUntracked,
      sizeBytes,
      size: formatBytes(sizeBytes),
      reason: '',
    };

    if (isUntracked) {
      const topDir = normPath.includes('/') ? normPath.split('/')[0] : null;
      if (topDir) {
        const cur = untrackedDirs.get(topDir) || { dir: topDir, fileCount: 0, totalBytes: 0 };
        cur.fileCount += normPath.endsWith('/') ? 0 : 1;
        cur.totalBytes += sizeBytes;
        untrackedDirs.set(topDir, cur);
      }
    }

    if (isUnmerged) {
      record.reason = 'UNMERGED_CONFLICT';
      buckets.blocker.push(record);
      continue;
    }

    if (isDeleted) {
      record.reason = record.staged ? 'STAGED_DELETION' : 'TRACKED_DELETION';
      buckets.include.push(record);
      continue;
    }

    if (isUntracked && normPath.endsWith('/')) {
      const hasGit = existsSafe(path.join(fullPath, '.git'));
      record.reason = hasGit ? 'NESTED_GIT_REPO' : 'UNTRACKED_DIRECTORY';
      buckets.exclude.push(record);
      continue;
    }

    if (isSecretFile(normPath)) {
      record.reason = 'SECRET_OR_CREDENTIAL_FILE';
      buckets.exclude.push(record);
      gitignoreSuggestions.add('.env*');
      continue;
    }

    const parts = normPath.split('/');
    const lowerParts = parts.map((p) => p.toLowerCase());
    const base = parts[parts.length - 1];
    const lowerBase = base.toLowerCase();
    const ext = path.posix.extname(lowerBase);

    if (getArchiveStem(normPath)) {
      record.reason = 'ARCHIVE_FILE';
      buckets.exclude.push(record);
      gitignoreSuggestions.add('*' + ext);
      continue;
    }

    if (BACKUP_EXTS.has(ext) || lowerBase.endsWith('~')) {
      record.reason = 'BACKUP_OR_TEMP_FILE';
      buckets.exclude.push(record);
      continue;
    }

    if (isUntracked && isCopyFilename(base)) {
      record.reason = 'DUPLICATE_OR_COPY_ARTIFACT';
      buckets.exclude.push(record);
      continue;
    }

    if (OS_BASENAMES.has(lowerBase) || OS_EXTS.has(ext)) {
      record.reason = 'OS_ARTIFACT';
      buckets.exclude.push(record);
      gitignoreSuggestions.add(base);
      continue;
    }

    const matchedDepDir = lowerParts.slice(0, -1).find((seg) => DEP_BUILD_DIRS.has(seg));
    if (isUntracked && (matchedDepDir || ext === '.pyc' || ext === '.pyo' || lowerBase.endsWith('.tsbuildinfo'))) {
      record.reason = 'DEPENDENCY_OR_BUILD_ARTIFACT';
      buckets.exclude.push(record);
      if (matchedDepDir) gitignoreSuggestions.add(matchedDepDir + '/');
      continue;
    }

    if (isUntracked && (lowerParts.slice(0, -1).some((seg) => seg === '.idea' || seg === '.vs' || (seg === '.vscode' && !vscodeHasTracked)))) {
      record.reason = 'IDE_LOCAL_CONFIG';
      buckets.exclude.push(record);
      continue;
    }

    const matchedScratchDir = lowerParts.slice(0, -1).find((seg) => SCRATCH_DIRS.has(seg) || /^(new folder|untitled|کپی|تست)/i.test(seg));
    if (isUntracked && (matchedScratchDir || ext === '.log')) {
      record.reason = 'SCRATCH_OR_LOG_FILE';
      buckets.exclude.push(record);
      if (ext === '.log') gitignoreSuggestions.add('*.log');
      if (matchedScratchDir) gitignoreSuggestions.add(matchedScratchDir + '/');
      continue;
    }

    // Check if inside an untracked directory matching an untracked archive stem
    if (isUntracked && parts.length > 1) {
      const matchedExtractedDir = lowerParts.slice(0, -1).find((seg) => {
        for (const stem of untrackedArchiveStems) {
          if (
            seg === stem ||
            seg === `${stem}-extracted` ||
            seg === `${stem}_extracted` ||
            seg === `${stem}-copy` ||
            seg.startsWith(`${stem} (`)
          ) {
            return true;
          }
        }
        return false;
      });
      if (matchedExtractedDir) {
        record.reason = 'LIKELY_EXTRACTED_ARCHIVE';
        buckets.exclude.push(record);
        continue;
      }
    }

    if (sizeBytes > maxBytes && !isLfsTracked(repoRoot, normPath)) {
      record.reason = `LARGE_FILE_OVER_${opts.maxMb}MB`;
      buckets.review.push(record);
      continue;
    }

    if (isUntracked && lowerParts.slice(0, -1).includes('vendor')) {
      record.reason = 'UNTRACKED_VENDOR_DIR';
      buckets.review.push(record);
      continue;
    }

    if (isUntracked && GENERATED_OFFICE_EXTS.has(ext)) {
      record.reason = 'GENERATED_BINARY_OR_DOC';
      buckets.review.push(record);
      continue;
    }

    if (isUntracked && /^(sample|output|export|dump|debug)[-_.]?/i.test(lowerBase)) {
      record.reason = 'SUSPICIOUS_OUTPUT_NAME';
      buckets.review.push(record);
      continue;
    }

    record.reason = record.staged ? 'STAGED_CHANGE' : (isUntracked ? 'NEW_PROJECT_FILE' : 'TRACKED_MODIFICATION');
    buckets.include.push(record);
  }

  const diffAlerts = scanDiffAlerts(repoRoot, hasHead);
  for (const a of diffAlerts) {
    if (a.severity === 'high') {
      buckets.blocker.push({
        path: a.file || '(unknown)',
        status: 'DIFF',
        staged: a.scope === 'staged',
        unstaged: a.scope === 'unstaged',
        untracked: false,
        sizeBytes: 0,
        size: '0 B',
        reason: `DIFF_${a.type}`,
      });
    }
  }

  const conventions = detectRepoConventions(repoRoot, hasHead);
  const result = {
    repo: {
      root: repoRoot,
      branch,
      hasHead,
      inProgress,
      alreadyHasStaged: rawEntries.some((e) => e.x !== ' ' && e.x !== '?'),
    },
    conventions,
    summary: {
      totalChanged: rawEntries.length,
      blockers: buckets.blocker.length,
      include: buckets.include.length,
      review: buckets.review.length,
      exclude: buckets.exclude.length,
      diffAlerts: diffAlerts.length,
    },
    buckets,
    untrackedDirectories: [...untrackedDirs.values()].map((d) => ({
      ...d,
      totalSize: formatBytes(d.totalBytes),
    })),
    diffAlerts,
    suggestedGitignore: [...gitignoreSuggestions],
  };

  if (opts.json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    printHumanReport(result);
  }
}

function printHumanReport(r) {
  console.log('=== GIT PREFLIGHT REPORT ===');
  console.log(`Repo:   ${r.repo.root}`);
  console.log(`Branch: ${r.repo.branch}${r.repo.hasHead ? '' : ' (initial commit)'}`);
  if (r.repo.inProgress.length) console.log(`State:  IN PROGRESS -> ${r.repo.inProgress.join(', ')}`);
  console.log(`Style:  ${r.conventions.detectedStyle}${r.conventions.commonScopes.length ? ` | Scopes: ${r.conventions.commonScopes.join(', ')}` : ''}`);
  if (r.conventions.configFiles.length) console.log(`Hooks/Configs: ${r.conventions.configFiles.join(', ')}`);
  if (r.conventions.recentSubjects.length) {
    console.log('\nRecent commits:');
    for (const s of r.conventions.recentSubjects) console.log(`  - ${s}`);
  }

  const printBucket = (title, items) => {
    console.log(`\n${title} (${items.length}):`);
    if (!items.length) {
      console.log('  (none)');
      return;
    }
    for (const item of items) {
      const origin = item.origPath ? `${item.origPath} -> ` : '';
      console.log(`  [${item.status}] ${origin}${item.path} (${item.size}) — ${item.reason}`);
    }
  };

  printBucket('BLOCKERS (MUST RESOLVE BEFORE COMMIT)', r.buckets.blocker);
  printBucket('INCLUDE CANDIDATES', r.buckets.include);
  printBucket('REVIEW (AMBIGUOUS — CONFIRM BEFORE STAGING)', r.buckets.review);
  printBucket('EXCLUDE (JUNK / ARCHIVE / SECRET — DO NOT STAGE)', r.buckets.exclude);

  if (r.untrackedDirectories.length) {
    console.log('\nUntracked top-level directories:');
    for (const d of r.untrackedDirectories) {
      console.log(`  - ${d.dir}/ (${d.fileCount} files, ${d.totalSize})`);
    }
  }

  if (r.diffAlerts.length) {
    console.log('\nDiff security/debug alerts:');
    for (const a of r.diffAlerts) {
      console.log(`  [${a.severity.toUpperCase()}] ${a.type} (${a.scope}) in ${a.file}: ${a.sample}`);
    }
  }

  if (r.suggestedGitignore.length) {
    console.log(`\nSuggested .gitignore patterns: ${r.suggestedGitignore.join(', ')}`);
  }
}

main();
