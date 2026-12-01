#!/usr/bin/env node
// Open the Scotty beads board at http://127.0.0.1:3197 (usage reporting off).
//   scotty           add the current repo (if it has .beads) to the board and open it
//   scotty <repo>    same for that repo
// Starts the server unless one is already running; Ctrl+C stops it.
// The one copy of this logic: bin/scotty.cmd (Windows) and bin/scotty (macOS) only call it.

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const BASE = 'http://127.0.0.1:3197';
const IS_WINDOWS = process.platform === 'win32';
const APP = IS_WINDOWS
  ? path.join(process.env.LOCALAPPDATA, 'Programs', 'bead-me-up-scotty')
  : path.join(os.homedir(), '.local', 'share', 'bead-me-up-scotty');

async function isUp() {
  try {
    const r = await fetch(`${BASE}/api/projects`, { signal: AbortSignal.timeout(2000) });
    return r.ok;
  } catch {
    return false;
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let repo = process.argv[2];
if (!repo && fs.existsSync('.beads')) repo = process.cwd();
if (repo) repo = path.resolve(repo);

let server = null;
if (!(await isUp())) {
  const env = {
    ...process.env,
    BD_BIN: path.join(os.homedir(), '.local', 'bin', IS_WINDOWS ? 'bd.exe' : 'bd'),
    NEXT_TELEMETRY_DISABLED: '1',
  };
  const next = path.join(APP, 'node_modules', 'next', 'dist', 'bin', 'next');
  server = spawn(process.execPath, [next, 'start', '-H', '127.0.0.1', '-p', '3197'], { cwd: APP, env, stdio: 'inherit' });
  let exited = false;
  server.on('exit', () => { exited = true; });
  for (let i = 0; !(await isUp()); i++) {
    if (exited || i >= 60) {
      console.error('Scotty did not start; is port 3197 in use?');
      process.exit(1);
    }
    await sleep(500);
  }
}

let url = BASE;
if (repo) {
  // Scotty only reads BEADS_REPO while it has no saved projects, so add the repo through its API.
  try {
    const r = await fetch(`${BASE}/api/projects`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: repo }),
    });
    if (!r.ok) throw new Error(String(r.status));
    url = `${BASE}/p/${(await r.json()).id}`;
  } catch {
    console.log(`\x1b[33mCould not add ${repo} to the board (no .beads? run /ticket-flow there first).\x1b[0m`);
  }
}
console.log(`Scotty: ${url}`);
if (server) {
  console.log('Ctrl+C to stop.');
  process.on('SIGINT', () => server.kill());
  server.on('exit', (code) => process.exit(code ?? 0));
} else {
  console.log('The server was already running in another terminal.');
}
