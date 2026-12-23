// Test how the installer handles the global rules it shares with Codex, on top of a finished test install.
//   node install.mjs --test-root <dir> --allow-unmerged
//   node scripts/test-rules-install.mjs <dir>
// Each install here is quick: the big parts are already in <dir>. Commit your changes first; the installer takes
// an uncommitted rule file for one that was edited in place.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(process.argv[2] || '');
const repo = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const claude = path.join(root, 'home', '.claude');
const codex = path.join(root, 'home', '.codex');
const agents = path.join(codex, 'AGENTS.md');
const rules = path.join(claude, 'shared.md');
const read = (file) => fs.readFileSync(file, 'utf8');
const shared = read(path.join(repo, 'shared.md'));
assert.ok(fs.existsSync(path.join(claude, 'claude-setup.json')), `${root} has no finished test install`);

function install({ options = ['--test-root', root], env = {} } = {}) {
  const r = spawnSync(process.execPath, [path.join(repo, 'install.mjs'), '--allow-unmerged', ...options],
    { encoding: 'utf8', env: { ...process.env, ...env } });
  return { ok: r.status === 0, text: `${r.stdout}${r.stderr}` };
}
const succeeds = (r) => { assert.ok(r.ok, r.text); return r.text; };
const refuses = (r, file) => { assert.ok(!r.ok && r.text.includes(file), r.text); return r.text; };
const backups = () => fs.existsSync(path.join(claude, 'backups'))
  ? fs.readdirSync(path.join(claude, 'backups')).map((d) => path.join(claude, 'backups', d)) : [];

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'claude-setup-test-'));
const cases = {
  'no Codex home folder: skipped, and not created'() {
    fs.rmSync(codex, { recursive: true, force: true });
    assert.match(succeeds(install()), /skipped codex\/AGENTS\.md/);
    assert.ok(!fs.existsSync(codex));
  },
  'Codex home folder: AGENTS.md holds the shared rules, and a test install ignores CODEX_HOME'() {
    fs.mkdirSync(codex);
    succeeds(install({ env: { CODEX_HOME: scratch } }));
    assert.equal(read(agents), shared);
    assert.deepEqual(fs.readdirSync(scratch), []);
  },
  'installing again changes nothing'() {
    succeeds(install());
    assert.equal(read(agents), shared);
    assert.equal(read(rules), shared);
  },
  'an AGENTS.md of the user\'s own: refused, then backed up and replaced when told to'() {
    fs.writeFileSync(agents, 'my own Codex rules\n');
    refuses(install(), agents);
    assert.equal(read(agents), 'my own Codex rules\n');
    const before = backups();
    succeeds(install({ options: ['--test-root', root, '--overwrite-local-edits'] }));
    assert.equal(read(agents), shared);
    const [added] = backups().filter((d) => !before.includes(d));
    assert.equal(read(path.join(added, 'codex_AGENTS.md')), 'my own Codex rules\n');
  },
  'shared.md edited in place: refused'() {
    fs.appendFileSync(rules, 'an edit made in place\n');
    refuses(install(), rules);
    assert.match(read(rules), /an edit made in place/);
    fs.copyFileSync(path.join(repo, 'shared.md'), rules);
  },
  'AGENTS.md linked to CLAUDE.md: refused, then only the link is replaced'() {
    if (process.platform === 'win32') return 'skipped: links need extra rights on Windows';
    fs.rmSync(agents);
    fs.symlinkSync(path.join(claude, 'CLAUDE.md'), agents);
    refuses(install(), agents);
    succeeds(install({ options: ['--test-root', root, '--overwrite-local-edits'] }));
    assert.equal(read(agents), shared);
    assert.equal(read(path.join(claude, 'CLAUDE.md')), read(path.join(repo, 'CLAUDE.md')));
  },
  'AGENTS.override.md: warned about'() {
    const override = path.join(codex, 'AGENTS.override.md');
    fs.writeFileSync(override, 'override\n');
    assert.ok(succeeds(install()).includes(`Warning: Codex reads ${override}`));
    fs.rmSync(override);
  },
  'CODEX_HOME is used outside a test install'() {
    // Only as far as the refusal: both edited files make it stop before it installs anything in the made-up home.
    const home = path.join(scratch, 'home');
    const codexHome = path.join(scratch, 'codex');
    fs.mkdirSync(path.join(home, '.claude'), { recursive: true });
    fs.mkdirSync(codexHome);
    fs.writeFileSync(path.join(home, '.claude', 'shared.md'), 'edited\n');
    fs.writeFileSync(path.join(codexHome, 'AGENTS.md'), 'my own Codex rules\n');
    refuses(install({ options: [], env: { HOME: home, USERPROFILE: home, CODEX_HOME: codexHome, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' } }),
      path.join(codexHome, 'AGENTS.md'));
    assert.equal(read(path.join(codexHome, 'AGENTS.md')), 'my own Codex rules\n');
  },
};

try {
  for (const [name, test] of Object.entries(cases)) console.log(`ok - ${name}${((note) => (note ? ` (${note})` : ''))(test())}`);
} finally {
  fs.rmSync(scratch, { recursive: true, force: true });
}
