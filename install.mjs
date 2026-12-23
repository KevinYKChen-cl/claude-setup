#!/usr/bin/env node
// Install my Claude Code setup, and the global rules Codex shares with it, on this machine (Windows or macOS).
// Safe to run again: finished parts are skipped.
// The one copy of the install logic; install.ps1 and install.sh only check for Node and call this.
//   node install.mjs
//   node install.mjs --test-root <dir>         install into a test folder instead of the real home
//   node install.mjs --allow-unmerged          install from a branch or uncommitted changes (testing a change)
//   node install.mjs --overwrite-local-edits   replace installed copies that were edited in place (backed up first)

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Versions. Change these to upgrade, then run the script again.
const POCOCK_COMMIT = '4ae2317ddb22b046e26455e4f9c9b3aaaf62212d'; // mattpocock/skills, 2026-10-31
const POCOCK_SKILLS = [
  'engineering/setup-matt-pocock-skills', 'engineering/grill-with-docs', 'productivity/grilling',
  'engineering/domain-modeling', 'engineering/to-spec', 'engineering/to-tickets', 'engineering/implement-spec',
  'engineering/implement', 'engineering/tdd', 'engineering/code-review', 'engineering/codebase-design',
];
const BD_VERSION = '1.3.4';
// From the release's checksums.txt, one archive per platform.
const BD_ARCHIVES = {
  'win32-x64': ['beads_1.3.4_windows_amd64.zip', 'e66e7b66c0d1ac6a878951462edddb4a177532aff3fc22989daac115feaaef11'],
  'win32-arm64': ['beads_1.3.4_windows_arm64.zip', '51de3ebe5b60e7dc6d4fe2817c7085cd593a33ad78d8dae9ce0f054457d80547'],
  'darwin-arm64': ['beads_1.3.4_darwin_arm64.tar.gz', 'b08a9c15bff80c42235f32946f94a6566a7d90944fe8afe45f3fd2f350596cdb'],
  'darwin-x64': ['beads_1.3.4_darwin_amd64.tar.gz', '05e713a2da8eeaba40b924184735d9a34d2da8669e4d3ac50cc716605ba10640'],
};
const SCOTTY_TAG = 'v0.4.0';
const SCOTTY_COMMIT = 'cf6dda198db15a77399d1d9e77292618a7d08fa1';
const SCOTTY_PORT = 3197;
const ARCHIFY_VERSION = '3.3.2';
const ARCHIFY_SHA256 = '932d915f83fdbf44796cc6b20b085455a763491306e1b8dee92047e11dddc0ea'; // archify.zip of release v3.3.2

const IS_WINDOWS = process.platform === 'win32';
const REPO = path.dirname(fileURLToPath(import.meta.url));

// ---------------------------------------------------------------- arguments and paths

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const testRootAt = args.indexOf('--test-root');
const TEST_ROOT = testRootAt >= 0 ? path.resolve(args[testRootAt + 1] || '') : null;
const ALLOW_UNMERGED = flag('--allow-unmerged');
const OVERWRITE_LOCAL_EDITS = flag('--overwrite-local-edits');
const known = new Set(['--test-root', '--allow-unmerged', '--overwrite-local-edits']);
const unknown = args.filter((a, i) => a.startsWith('--') && !known.has(a) && args[i - 1] !== '--test-root');
if (unknown.length || (testRootAt >= 0 && !args[testRootAt + 1])) {
  console.error(`Unknown or incomplete option: ${unknown.join(' ') || '--test-root needs a folder'}`);
  process.exit(2);
}

const HOME = TEST_ROOT ? path.join(TEST_ROOT, 'home') : os.homedir();
// Where Scotty is built: %LOCALAPPDATA%\Programs on Windows, ~/.local/share elsewhere.
const APP_DIR = TEST_ROOT
  ? path.join(TEST_ROOT, IS_WINDOWS ? 'localappdata' : 'share')
  : IS_WINDOWS ? process.env.LOCALAPPDATA : path.join(os.homedir(), '.local', 'share');
const CLAUDE_DIR = path.join(HOME, '.claude');
const SKILLS_DIR = path.join(CLAUDE_DIR, 'skills');
const BIN_DIR = path.join(HOME, '.local', 'bin');
const SCOTTY_DIR = IS_WINDOWS ? path.join(APP_DIR, 'Programs', 'bead-me-up-scotty') : path.join(APP_DIR, 'bead-me-up-scotty');
const COMPACT_FILE = 'compact-instructions.md';
// Codex reads its global rules from CODEX_HOME, ~/.codex unless set. A test install never leaves the test folder.
const CODEX_DIR = !TEST_ROOT && process.env.CODEX_HOME ? path.resolve(process.env.CODEX_HOME) : path.join(HOME, '.codex');
const done = [];

// ---------------------------------------------------------------- helpers

const step = (text) => console.log(`\n== ${text}`);
const warn = (text) => console.log(`\x1b[33m${text}\x1b[0m`);
const stop = (lines) => { lines.forEach((l, i) => (i === 0 ? warn(l) : console.log(l))); process.exit(1); };
const today = () => new Date().toISOString().slice(0, 10);

// npm is a .cmd file on Windows, which Node starts only through cmd.exe. Name cmd.exe directly instead of passing
// shell: true, which joins the arguments without quoting them.
const npmCommand = (npmArgs) => (IS_WINDOWS ? ['cmd.exe', ['/d', '/s', '/c', 'npm', ...npmArgs]] : ['npm', npmArgs]);

function run(cmd, cmdArgs, opts = {}) {
  // Run a command and stop on a non-zero exit code.
  const r = spawnSync(cmd, cmdArgs, { stdio: 'inherit', ...opts });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error(`failed (${r.status}): ${cmd} ${cmdArgs.join(' ')}`);
}

function output(cmd, cmdArgs, opts = {}) {
  // A command's trimmed output, or null when it fails.
  const r = spawnSync(cmd, cmdArgs, { encoding: 'utf8', ...opts });
  return r.status === 0 ? r.stdout.trim() : null;
}

const git = (...a) => output('git', ['-C', REPO, ...a]);
const has = (cmd) => output(IS_WINDOWS ? 'where' : 'which', [cmd]) !== null;

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'claude-setup-'));
}

function copyFolder(from, to) {
  fs.rmSync(to, { recursive: true, force: true });
  fs.cpSync(from, to, { recursive: true });
}

const sha256 = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');

async function download(url, file) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`download failed (${r.status}): ${url}`);
  fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()));
}

// The bsdtar that comes with Windows 10+ and macOS reads both .zip and .tar.gz. On Windows, name it by path: a GNU tar
// earlier on PATH (Git for Windows ships one) reads "C:" as a remote host and cannot open a zip.
const TAR = IS_WINDOWS ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'tar';

function extract(archive, into) {
  fs.mkdirSync(into, { recursive: true });
  run(TAR, ['-xf', archive, '-C', into]);
}

function findFile(dir, name) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const found = findFile(p, name);
      if (found) return found;
    } else if (entry.name === name) {
      return p;
    }
  }
  return null;
}

function listFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? listFiles(p) : [p];
  });
}

function isCommitted(file, repoPath) {
  // True when the file's content was committed to this repo at some point (the bytes git would store for
  // repoPath). An installed copy always is; a copy edited in place is not.
  const blob = git('hash-object', `--path=${repoPath}`, file);
  return blob !== null && git('cat-file', '-e', blob) !== null;
}

function portInUse(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host: '127.0.0.1', port });
    socket.setTimeout(1500);
    socket.once('connect', () => { socket.destroy(); resolve(true); });
    socket.once('error', () => resolve(false));
    socket.once('timeout', () => { socket.destroy(); resolve(false); });
  });
}

// ---------------------------------------------------------------- steps

async function main() {
  step('Checking tools');
  const missing = [];
  const hint = (win, mac) => (IS_WINDOWS ? win : mac);
  if (!has('git')) missing.push(`Git (${hint('winget install Git.Git', 'xcode-select --install')})`);
  if (Number(process.versions.node.split('.')[0]) < 20) {
    missing.push(`Node.js 20 or newer (found ${process.version}; ${hint('winget upgrade OpenJS.NodeJS.LTS', 'brew upgrade node')})`);
  }
  if (!has('npm')) missing.push('npm (comes with Node.js)');
  if (IS_WINDOWS ? !fs.existsSync(TAR) : !has('tar')) missing.push('tar (comes with Windows 10 and macOS)');
  if (missing.length) stop(['Missing tools. Install them, open a new terminal, and run this script again:', ...missing.map((m) => `  - ${m}`)]);
  if (!has('claude')) warn('Note: Claude Code (claude) is not on PATH. The setup still installs; install Claude Code to use it.');
  fs.mkdirSync(SKILLS_DIR, { recursive: true });
  fs.mkdirSync(BIN_DIR, { recursive: true });

  step('This repo: only what is merged into main');
  const branch = git('rev-parse', '--abbrev-ref', 'HEAD');
  const head = git('rev-parse', 'HEAD');
  if (!head) stop([`${REPO} is not a git clone. Clone the repo (see README) and run the installer from the clone.`]);
  const dirty = git('status', '--porcelain');
  git('fetch', '-q', 'origin', 'main');
  const originMain = git('rev-parse', 'origin/main');
  const problems = [];
  if (branch !== 'main') problems.push(`on branch '${branch}', not main`);
  if (dirty) problems.push('uncommitted changes:', ...dirty.split('\n').map((l) => `    ${l}`));
  if (originMain && head !== originMain && branch === 'main') problems.push('main is not the same as origin/main (git pull, or push first)');
  if (problems.length) {
    if (!ALLOW_UNMERGED) {
      stop(['Stopped: this installs only main as merged on GitHub, and this checkout is', ...problems.map((p) => `  ${p}`),
        'Switch to main and git pull. To try a branch on this machine, run again with --allow-unmerged.']);
    }
    warn('Installing anyway (--allow-unmerged):');
    problems.forEach((p) => console.log(`  ${p}`));
  }
  console.log(`commit ${head.slice(0, 7)} on ${branch}`);

  // What claude-setup installed last time on this machine: where the repo was and at which commit.
  const recordFile = path.join(CLAUDE_DIR, 'claude-setup.json');
  const record = fs.existsSync(recordFile) ? JSON.parse(fs.readFileSync(recordFile, 'utf8')) : null;
  if (record?.commit && record.commit !== head) {
    const stat = git('diff', '--stat', record.commit, head, '--', 'CLAUDE.md', 'shared.md', COMPACT_FILE, 'settings-hooks.json', 'skills', 'install.mjs', 'bin');
    if (stat) {
      console.log(`Changed since the last install (${record.commit.slice(0, 7)}):`);
      stat.split('\n').forEach((l) => console.log(`  ${l}`));
    } else if (stat === null) {
      console.log(`The last install was from commit ${record.commit.slice(0, 7)}, which this clone does not have.`);
    }
  }

  // The files this repo installs: the global rules, the auto-compact instructions and every folder in skills/.
  // repoPath is where a copy comes from in this repo, when that is not its name.
  const managed = ['CLAUDE.md', 'shared.md', COMPACT_FILE].map((name) => ({ name, source: path.join(REPO, name), target: path.join(CLAUDE_DIR, name) }));
  // CLAUDE.md imports shared.md with @shared.md. Codex has no such import, so its AGENTS.md is a copy of shared.md.
  const hasCodex = fs.existsSync(CODEX_DIR);
  if (hasCodex) managed.push({ name: 'codex/AGENTS.md', repoPath: 'shared.md', source: path.join(REPO, 'shared.md'), target: path.join(CODEX_DIR, 'AGENTS.md') });
  for (const e of fs.readdirSync(path.join(REPO, 'skills'), { withFileTypes: true })) {
    if (e.isDirectory()) managed.push({ name: `skills/${e.name}`, source: path.join(REPO, 'skills', e.name), target: path.join(SKILLS_DIR, e.name) });
  }

  step('Installed copies edited in place');
  // A copy whose content was never committed here was edited there, or was there before this install (a Codex
  // AGENTS.md of the user's own). Installing would replace it, so stop and say which, unless told to overwrite.
  // Edits belong in this repo (AGENTS.md says how). This install writes no links, so a link is never its own copy.
  const edited = [];
  for (const m of managed) {
    if (!fs.existsSync(m.target)) continue;
    if (fs.statSync(m.target).isDirectory()) {
      for (const f of listFiles(m.target)) {
        const rel = path.relative(m.target, f).split(path.sep).join('/');
        if (!isCommitted(f, `${m.name}/${rel}`)) edited.push(f);
      }
    } else if (fs.lstatSync(m.target).isSymbolicLink() || !isCommitted(m.target, m.repoPath ?? m.name)) {
      edited.push(m.target);
    }
  }
  if (edited.length) {
    if (!OVERWRITE_LOCAL_EDITS) {
      stop(['Stopped: the install would replace these files, but they were edited in place or were not written by it:', ...edited.map((e) => `  ${e}`),
        'To keep what they say, put it in this repo (branch and PR, see AGENTS.md), then install again.',
        'To discard them, run again with --overwrite-local-edits; they are backed up first.']);
    }
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
    const backupDir = path.join(CLAUDE_DIR, 'backups', `claude-setup-${stamp}`);
    fs.mkdirSync(backupDir, { recursive: true });
    for (const m of managed) {
      if (fs.existsSync(m.target)) fs.cpSync(m.target, path.join(backupDir, m.name.replace('/', '_')), { recursive: true });
    }
    warn(`overwriting; the old copies are backed up in ${backupDir}`);
  } else {
    console.log('none');
  }

  step('Global rules and skills from this repo');
  for (const m of managed) {
    if (fs.statSync(m.source).isDirectory()) copyFolder(m.source, m.target);
    else {
      fs.rmSync(m.target, { force: true }); // replace a link, don't write through it
      fs.copyFileSync(m.source, m.target);
    }
    console.log(`installed ${m.name}`);
  }
  if (!hasCodex) console.log(`skipped codex/AGENTS.md: no Codex home folder (${CODEX_DIR}). Run this again after installing Codex.`);
  const override = path.join(CODEX_DIR, 'AGENTS.override.md');
  if (fs.existsSync(override)) warn(`Warning: Codex reads ${override} instead of AGENTS.md, so it will not see the shared rules. Remove or merge that file to use them.`);
  done.push(managed.map((m) => m.name).join(', '));

  const installedHooks = installHooks(record?.hooks);
  await installArchify();
  installPocock();
  await installBd();
  await installScotty();
  const pathChanged = addBinToPath();

  step('Record');
  // Where this repo is on this machine and what it installed: the global rules tell agents to edit the repo,
  // not the copies, and find it here.
  fs.writeFileSync(recordFile, `${JSON.stringify({
    repo: REPO, remote: git('remote', 'get-url', 'origin'), branch, commit: head,
    installedAt: new Date().toISOString().slice(0, 19), installs: managed.map((m) => m.name),
    hooks: installedHooks,
  }, null, 2)}\n`);
  console.log(`wrote ${recordFile}`);

  step('Done');
  console.log(done.length ? `Installed or updated: ${done.join(', ')}` : 'Everything was already up to date.');
  if (pathChanged) console.log('Open a new terminal so bd and scotty are found.');
  if (hasCodex) console.log('Start a new Codex session to pick up the global rules.');
  console.log('Start a new Claude Code session to pick up the rules and skills. In a repo, type /ticket-flow; to explain a repo or a change, type /code-tour.');
}

function installHooks(previous) {
  step('Hooks from settings-hooks.json');
  // settings-hooks.json holds hooks in the same shape as the "hooks" key of settings.json. {{CLAUDE_DIR}} becomes
  // ~/.claude with forward slashes, which work in bash and PowerShell, whichever runs the hook. settings.json is the
  // user's file: only the hooks this repo installed last time (named in the record) are removed and the current ones
  // added; everything else in it stays as it is.
  const claudeDir = CLAUDE_DIR.split(path.sep).join('/');
  const wanted = JSON.parse(fs.readFileSync(path.join(REPO, 'settings-hooks.json'), 'utf8').replaceAll('{{CLAUDE_DIR}}', claudeDir));
  const settingsFile = path.join(CLAUDE_DIR, 'settings.json');
  let settings = {};
  if (fs.existsSync(settingsFile)) {
    try {
      settings = JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
    } catch (e) {
      stop([`Stopped: ${settingsFile} is not valid JSON (${e.message}).`, 'Fix it, then run the install again.']);
    }
  }
  const before = JSON.stringify(settings);
  const hooks = (settings.hooks ??= {});

  const installedBefore = (event, matcher, h) => (previous ?? []).some((p) => p.event === event && p.matcher === matcher && p.command === h.command);
  for (const [event, groups] of Object.entries(hooks)) {
    hooks[event] = groups.filter((g) => {
      const had = (g.hooks ?? []).length;
      g.hooks = (g.hooks ?? []).filter((h) => !installedBefore(event, g.matcher ?? '', h));
      return g.hooks.length > 0 || had === 0;
    });
    if (hooks[event].length === 0) delete hooks[event];
  }

  const installed = [];
  for (const [event, groups] of Object.entries(wanted)) {
    for (const g of groups) {
      const matcher = g.matcher ?? '';
      const list = (hooks[event] ??= []);
      let group = list.find((x) => (x.matcher ?? '') === matcher);
      if (!group) list.push((group = { ...(g.matcher !== undefined && { matcher: g.matcher }), hooks: [] }));
      for (const h of g.hooks) {
        if (!group.hooks.some((x) => x.type === h.type && x.command === h.command)) group.hooks.push(h);
        installed.push({ event, matcher, command: h.command });
      }
    }
  }
  if (Object.keys(hooks).length === 0) delete settings.hooks;

  if (JSON.stringify(settings) === before) {
    console.log('already set');
  } else {
    fs.writeFileSync(settingsFile, `${JSON.stringify(settings, null, 2)}
`);
    done.push('hooks');
    console.log(`updated ${settingsFile}`);
  }
  installed.forEach((h) => console.log(`  ${h.event}${h.matcher ? ` (${h.matcher})` : ''}: ${h.command}`));
  return installed;
}

async function installArchify() {
  step(`archify ${ARCHIFY_VERSION} (used by code-tour)`);
  const dir = path.join(SKILLS_DIR, 'archify');
  const skill = path.join(dir, 'SKILL.md');
  const marker = path.join(SKILLS_DIR, 'ARCHIFY_VERSION.txt');
  const manualOnly = 'disable-model-invocation: true';
  if (fs.existsSync(skill) && fs.existsSync(marker) && fs.readFileSync(marker, 'utf8').includes(`archify ${ARCHIFY_VERSION},`)
      && fs.readFileSync(skill, 'utf8').includes(manualOnly)) {
    console.log('already installed');
    return;
  }
  const tmp = tempDir();
  try {
    const zip = path.join(tmp, 'archify.zip');
    await download(`https://github.com/tt-a1i/archify/releases/download/v${ARCHIFY_VERSION}/archify.zip`, zip);
    const hash = sha256(zip);
    if (hash !== ARCHIFY_SHA256) throw new Error(`archify download checksum mismatch: ${hash}`);
    extract(zip, path.join(tmp, 'out'));
    copyFolder(path.join(tmp, 'out', 'archify'), dir);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  // Manual only: archify's long description stays out of every session's context and it never starts on its own.
  // code-tour reads its files and runs its CLI directly; /archify still works when typed.
  let text = fs.readFileSync(skill, 'utf8');
  if (!text.includes(manualOnly)) {
    text = text.replace(/^name: archify\r?$/m, `name: archify\n${manualOnly}`);
    if (!text.includes(manualOnly)) throw new Error(`could not mark ${skill} as manual only`);
    fs.writeFileSync(skill, text);
  }
  run(process.execPath, [path.join(dir, 'bin', 'archify.mjs'), 'doctor']);
  fs.writeFileSync(marker, `archify ${ARCHIFY_VERSION}, installed ${today()}\n`);
  done.push(`archify ${ARCHIFY_VERSION}`);
  console.log('installed, checksum OK, manual only');
}

function installPocock() {
  step(`Pocock skills (${POCOCK_COMMIT.slice(0, 7)})`);
  const marker = path.join(SKILLS_DIR, 'POCOCK_VERSION.txt');
  const haveAll = POCOCK_SKILLS.every((s) => fs.existsSync(path.join(SKILLS_DIR, path.basename(s))));
  if (haveAll && fs.existsSync(marker) && fs.readFileSync(marker, 'utf8').includes(POCOCK_COMMIT.slice(0, 7))) {
    console.log('already installed');
    return;
  }
  const tmp = tempDir();
  try {
    const clone = path.join(tmp, 'skills');
    run('git', ['clone', '-q', 'https://github.com/mattpocock/skills.git', clone]);
    run('git', ['-C', clone, 'checkout', '-q', POCOCK_COMMIT]);
    for (const s of POCOCK_SKILLS) copyFolder(path.join(clone, 'skills', ...s.split('/')), path.join(SKILLS_DIR, path.basename(s)));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  fs.writeFileSync(marker, `mattpocock/skills ${POCOCK_COMMIT}, installed ${today()}\n`);
  done.push(`Pocock skills (${POCOCK_SKILLS.length})`);
  console.log(`installed ${POCOCK_SKILLS.length} skills`);
}

async function installBd() {
  step(`beads: bd ${BD_VERSION}`);
  const bd = path.join(BIN_DIR, IS_WINDOWS ? 'bd.exe' : 'bd');
  const current = fs.existsSync(bd) ? output(bd, ['version']) : null;
  if (current && new RegExp(`bd version ${BD_VERSION.replace(/\./g, '\\.')} `).test(`${current} `)) {
    console.log('already installed');
    return;
  }
  const platform = `${process.platform}-${process.arch}`;
  const archive = BD_ARCHIVES[platform];
  if (!archive) throw new Error(`no bd ${BD_VERSION} download listed for ${platform}; add it to BD_ARCHIVES`);
  const [name, expected] = archive;
  const tmp = tempDir();
  try {
    const file = path.join(tmp, name);
    await download(`https://github.com/gastownhall/beads/releases/download/v${BD_VERSION}/${name}`, file);
    const hash = sha256(file);
    if (hash !== expected) throw new Error(`bd download checksum mismatch: ${hash}`);
    extract(file, path.join(tmp, 'out'));
    const found = findFile(path.join(tmp, 'out'), path.basename(bd));
    if (!found) throw new Error(`${name} has no ${path.basename(bd)}`);
    fs.copyFileSync(found, bd);
    if (!IS_WINDOWS) fs.chmodSync(bd, 0o755);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  done.push(`bd ${BD_VERSION}`);
  console.log(`installed, checksum OK: ${output(bd, ['version'])}`);
}

async function installScotty() {
  step(`Scotty board ${SCOTTY_TAG}`);
  const marker = path.join(SCOTTY_DIR, '.claude-setup-version');
  process.env.NEXT_TELEMETRY_DISABLED = '1';
  if (fs.existsSync(marker) && fs.readFileSync(marker, 'utf8').trim() === SCOTTY_COMMIT) {
    console.log('already installed');
  } else {
    // A running board holds files in its folder: deleting it would stop halfway and leave Scotty broken.
    if (!TEST_ROOT && fs.existsSync(SCOTTY_DIR) && await portInUse(SCOTTY_PORT)) {
      stop([`Stopped: something is listening on port ${SCOTTY_PORT}, most likely the Scotty board. Close it, then run this again.`]);
    }
    fs.rmSync(SCOTTY_DIR, { recursive: true, force: true });
    fs.mkdirSync(path.dirname(SCOTTY_DIR), { recursive: true });
    run('git', ['clone', '-q', '--depth', '1', '--branch', SCOTTY_TAG, 'https://github.com/brendan-appstart/bead-me-up-scotty.git', SCOTTY_DIR]);
    const scottyHead = output('git', ['-C', SCOTTY_DIR, 'rev-parse', 'HEAD']);
    if (scottyHead !== SCOTTY_COMMIT) throw new Error(`Scotty ${SCOTTY_TAG} is ${scottyHead}, expected ${SCOTTY_COMMIT}`);
    run(...npmCommand(['ci', '--no-audit', '--no-fund']), { cwd: SCOTTY_DIR });
    // Next.js refuses the first build of a version it lists as having a known security vulnerability, and allows
    // the same build again right after that reminder. Scotty v0.4.0 pins one (Next.js 16.4.1) and has no newer
    // release yet, so build again once and say so. Upgrade Scotty when it ships a fix.
    const build = () => spawnSync(...npmCommand(['run', 'build']), { cwd: SCOTTY_DIR, encoding: 'utf8' });
    let result = build();
    if (result.status !== 0 && `${result.stdout}${result.stderr}`.includes('known security vulnerability')) {
      warn(`Warning: Next.js reports a known security vulnerability in the version Scotty ${SCOTTY_TAG} uses. Building again as Next.js allows; upgrade Scotty when a fixed release is out.`);
      result = build();
    }
    if (result.status !== 0) {
      console.log(`${result.stdout}${result.stderr}`.split('\n').slice(-30).join('\n'));
      throw new Error(`Scotty build failed (${result.status})`);
    }
    // An empty POSTHOG_KEY turns Scotty's usage reporting off.
    fs.writeFileSync(path.join(SCOTTY_DIR, '.env'), 'POSTHOG_KEY=\nNEXT_TELEMETRY_DISABLED=1\n');
    fs.writeFileSync(marker, `${SCOTTY_COMMIT}\n`);
    done.push(`Scotty ${SCOTTY_TAG}`);
    console.log('installed');
  }
  // The usage-statistics switch in Scotty's settings, kept off.
  const config = path.join(HOME, '.config', 'bead-me-up-scotty');
  fs.mkdirSync(config, { recursive: true });
  fs.writeFileSync(path.join(config, 'telemetry.json'), '{"enabled":false}');
  // The scotty command: one Node script, and the shell wrapper for this platform.
  fs.copyFileSync(path.join(REPO, 'bin', 'scotty.mjs'), path.join(BIN_DIR, 'scotty.mjs'));
  const wrapper = IS_WINDOWS ? 'scotty.cmd' : 'scotty';
  fs.copyFileSync(path.join(REPO, 'bin', wrapper), path.join(BIN_DIR, wrapper));
  if (!IS_WINDOWS) fs.chmodSync(path.join(BIN_DIR, wrapper), 0o755);
  console.log('telemetry off; scotty command in ~/.local/bin');
}

function addBinToPath() {
  step('PATH');
  if (TEST_ROOT) {
    console.log('test install: PATH not changed');
    return false;
  }
  if (!IS_WINDOWS) {
    // A shell's startup file is personal: say what to add instead of editing it.
    if ((process.env.PATH || '').split(':').includes(BIN_DIR)) {
      console.log('~/.local/bin already on PATH');
    } else {
      warn('~/.local/bin is not on PATH. Add this line to ~/.zshrc (or your shell\'s startup file), then open a new terminal:');
      console.log('  export PATH="$HOME/.local/bin:$PATH"');
    }
    return false;
  }
  // The user PATH in the registry, not setx: setx cuts a PATH longer than 1024 characters.
  const ps = (script) => output('powershell', ['-NoProfile', '-Command', script]);
  const userPath = ps("[Environment]::GetEnvironmentVariable('Path', 'User')") ?? '';
  if (userPath.split(';').includes(BIN_DIR)) {
    console.log('~/.local/bin already on PATH');
    return false;
  }
  const newPath = [userPath.replace(/;+$/, ''), BIN_DIR].filter(Boolean).join(';').replace(/'/g, "''");
  if (ps(`[Environment]::SetEnvironmentVariable('Path', '${newPath}', 'User')`) === null) throw new Error('could not add ~/.local/bin to the user PATH');
  console.log('added ~/.local/bin to your user PATH');
  return true;
}

main().catch((e) => {
  console.error(`\x1b[31m${e.message}\x1b[0m`);
  process.exit(1);
});
