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

const sharedRules = fs.readFileSync(new URL('../shared.md', import.meta.url), 'utf8');
const holdsSharedRules = (p) => exists(p) && fs.readFileSync(p, 'utf8') === sharedRules;
const claudeMd = path.join(home, '.claude', 'CLAUDE.md');
expect(exists(claudeMd) && /^@shared\.md\r?\n/.test(fs.readFileSync(claudeMd, 'utf8')), 'CLAUDE.md that starts with @shared.md');
expect(holdsSharedRules(path.join(home, '.claude', 'shared.md')), 'shared.md');
// Installed only on a machine that has Codex.
if (exists(path.join(home, '.codex'))) expect(holdsSharedRules(path.join(home, '.codex', 'AGENTS.md')), 'Codex AGENTS.md with the text of shared.md');
expect(exists(path.join(home, '.claude', 'compact-instructions.md')), 'compact-instructions.md');
const settings = path.join(home, '.claude', 'settings.json');
const hooks = exists(settings) ? JSON.parse(fs.readFileSync(settings, 'utf8')).hooks ?? {} : {};
const claudeDir = path.join(home, '.claude').split(path.sep).join('/');
const wanted = JSON.parse(fs.readFileSync(new URL('../settings-hooks.json', import.meta.url), 'utf8').replaceAll('{{CLAUDE_DIR}}', claudeDir));
for (const [event, groups] of Object.entries(wanted)) {
  for (const g of groups) {
    for (const h of g.hooks) {
      expect((hooks[event] ?? []).some((x) => (x.matcher ?? '') === (g.matcher ?? '') && x.hooks?.some((y) => y.command === h.command)),
        `${event} hook in settings.json: ${h.command}`);
    }
  }
}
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
