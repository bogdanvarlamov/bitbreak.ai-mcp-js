// The server refuses a daemon of another version line (1.2, 9.2). Fake daemons answer the health
// check as a daemon of another line would. The built server exits with 1 and says what to upgrade,
// writes nothing on the MCP channel, and sends the fake nothing but the health check, without the
// access token.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import { CONTROL_FILE, TOKEN_FILE } from '@bitbreak/daemon';
import { LINE, MCP_VERSION } from '../src/version.js';
import { CLI, tmpDir } from './helpers.js';

interface Fake {
  dataDir: string;
  /** The requests it got, as `<method> <path>`. */
  seen: string[];
  /** Their authorization headers. */
  tokens: Array<string | undefined>;
}

const servers: http.Server[] = [];
after(() => servers.forEach((s) => s.close()));

/** A server that answers GET /health with `health`, and a data dir whose control.json names it. */
async function fakeDaemon(health: object): Promise<Fake> {
  const fake: Fake = { dataDir: tmpDir('fake'), seen: [], tokens: [] };
  const server = http.createServer((req, res) => {
    fake.seen.push(`${req.method} ${req.url}`);
    fake.tokens.push(req.headers.authorization);
    const ok = req.method === 'GET' && req.url === '/health';
    res.writeHead(ok ? 200 : 404, { 'content-type': 'application/json' });
    res.end(JSON.stringify(ok ? health : { error: 'not found' }));
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  fs.writeFileSync(path.join(fake.dataDir, CONTROL_FILE), JSON.stringify({ port, pid: process.pid, startedAt: 0 }));
  fs.writeFileSync(path.join(fake.dataDir, TOKEN_FILE), 'the-token');
  return fake;
}

/** Run the built server on a data dir until it exits. It is killed after 30 s. */
function runServer(dataDir: string): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [CLI, '--data-dir', dataDir], { windowsHide: true });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (s: string) => (stdout += s));
    child.stderr.setEncoding('utf8').on('data', (s: string) => (stderr += s));
    const timer = setTimeout(() => child.kill(), 30000);
    child.on('error', reject);
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
  });
}

/** Run the server on a fake daemon, check that it refused it, and return what it said. */
async function refused(fake: Fake): Promise<string> {
  const r = await runServer(fake.dataDir);
  assert.equal(r.code, 1, r.stderr);
  assert.equal(r.stdout, '', 'nothing on the MCP channel');
  assert.ok(
    fake.seen.length > 0 && fake.seen.every((s) => s === 'GET /health'),
    `only the health check, not ${fake.seen.join(', ')}`,
  );
  assert.ok(
    fake.tokens.every((t) => t === undefined),
    'the access token goes to no daemon of another line',
  );
  const said = r.stderr.split(/\r?\n/).find((l) => l.startsWith('bitbreak-mcp: '));
  assert.ok(said, r.stderr);
  return said;
}

const versions = (v: string) => ({ daemon: v, sdk: v, protocol: `bitbreak/${v.split('.').slice(0, 2).join('.')}` });

/** The version line after this server's, which a newer daemon is of. */
const [major, minor] = LINE.split('.').map(Number);
const NEXT = `${major}.${minor + 1}`;

describe('the server refuses a daemon of another version line', () => {
  for (const [version, line, upgrade] of [
    [`${NEXT}.0`, NEXT, 'bitbreak-mcp'],
    ['0.1.1', '0.1', 'the daemon'],
  ])
    test(`a ${version} daemon: the server says to upgrade ${upgrade}`, { timeout: 60000 }, async () => {
      const fake = await fakeDaemon(versions(version));
      assert.equal(
        await refused(fake),
        `bitbreak-mcp: the daemon on ${fake.dataDir} is ${version}, of the ${line} line, and bitbreak-mcp is ${MCP_VERSION}, of the ${LINE} line: upgrade ${upgrade}, so that both are of one version line`,
      );
    });

  test('a 0.1 daemon, whose health check names no daemon version: the server says to run one of this line', async () => {
    const fake = await fakeDaemon({ ok: true, version: 'v1' });
    const said = await refused(fake);
    assert.ok(said.includes('it is a daemon older than 0.2, or another program'), said);
    assert.ok(said.endsWith(`run a daemon of the ${LINE} line`), said);
  });
});
