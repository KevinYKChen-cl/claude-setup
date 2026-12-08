// Check a finished install under a test root: every part the installer claims to install is there.
//   node scripts/check-install.mjs <test-root>
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(process.argv[2] || '');
const isWindows = process.platform === 'win32';
const home = path.join(root, 'home');
const skills = path.join(home, '.claude', 'skills');
const bin = path.join(home, '.local', 'bin');
const scotty = isWindows
  ? path.join(root, 'localappdata', 'Programs', 'bead-me-up-scotty')
  : path.join(root, 'share', 'bead-me-up-scotty');

const problems = [];
const expect = (ok, what) => { if (!ok) problems.push(what); };
const exists = (p) => fs.existsSync(p);

expect(exists(path.join(home, '.claude', 'CLAUDE.md')), 'CLAUDE.md');
expect(exists(path.join(home, '.claude', 'compact-instructions.md')), 'compact-instructions.md');
const settings = path.join(home, '.claude', 'settings.json');
const preCompact = exists(settings) ? JSON.parse(fs.readFileSync(settings, 'utf8')).hooks?.PreCompact ?? [] : [];
expect(preCompact.some((g) => g.matcher === 'auto' && g.hooks?.some((h) => h.command?.includes('compact-instructions.md'))),
  'PreCompact hook in settings.json');
for (const s of ['ticket-flow', 'code-tour', 'brainstorming', 'archify', 'grilling', 'implement-spec', 'to-tickets']) {
  expect(exists(path.join(skills, s, 'SKILL.md')), `skills/${s}/SKILL.md`);
}
const archify = path.join(skills, 'archify', 'SKILL.md');
expect(exists(archify) && fs.readFileSync(archify, 'utf8').includes('disable-model-invocation: true'), 'archify marked manual only');
const bd = path.join(bin, isWindows ? 'bd.exe' : 'bd');
const version = exists(bd) ? spawnSync(bd, ['version'], { encoding: 'utf8' }).stdout : '';
expect(/bd version 1\.3\.4 /.test(`${version} `), `bd version 1.3.4 (got: ${version.trim() || 'nothing'})`);
expect(exists(path.join(scotty, '.next', 'BUILD_ID')), 'Scotty built');
expect(exists(path.join(scotty, '.claude-setup-version')), 'Scotty version marker');
expect(exists(path.join(bin, 'scotty.mjs')) && exists(path.join(bin, isWindows ? 'scotty.cmd' : 'scotty')), 'scotty command');
const record = path.join(home, '.claude', 'claude-setup.json');
expect(exists(record) && JSON.parse(fs.readFileSync(record, 'utf8')).commit, 'claude-setup.json with a commit');

if (problems.length) {
  console.error(`Missing after install:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
  process.exit(1);
}
console.log('install check passed');
