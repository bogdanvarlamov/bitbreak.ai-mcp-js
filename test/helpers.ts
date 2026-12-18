// Test helpers: temporary directories, quiet daemons on loopback, the built server, and waiting.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { DaemonConfig } from '@bitbreak/daemon';
import type { Logger } from '@bitbreak/sdk';

const ROOT = path.join(os.tmpdir(), 'bitbreak-mcp-tests');

/** A new empty directory under the system's temp dir. */
export function tmpDir(name: string): string {
  const dir = path.join(ROOT, `${name}-${process.pid}-${Math.random().toString(36).slice(2, 8)}`);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** A logger that prints only when BITBREAK_TEST_LOG=1. */
function testLogger(label: string): Logger {
  const out = (lvl: string) => (m: string) => {
    if (process.env.BITBREAK_TEST_LOG === '1') console.log(`[${label}] ${lvl} ${m}`);
  };
  return { debug: out('debug'), info: out('info'), warn: out('warn'), error: out('error') };
}

/** A daemon config for tests: loopback networking with free ports and no LAN discovery, a free control port, a quiet logger. */
export function testConfig(dataDir: string, label: string): DaemonConfig {
  return {
    node: {
      dataDir,
      network: { mdns: false, tcpPort: 0, wsPort: 0, admitTcpPort: 0, admitWsPort: 0, listenHost: '127.0.0.1' },
      logger: testLogger(label),
    },
    control: { port: 0 },
  };
}

/** The built server. npm test builds it before it runs the tests. */
export const CLI = fileURLToPath(new URL('../dist/cli.js', import.meta.url));

/** Wait until `fn` returns something truthy, and return it. */
export async function until<T>(
  fn: () => T | undefined | false | null | Promise<T | undefined | false | null>,
  timeoutMs = 30000,
  what = 'condition',
): Promise<T> {
  const start = Date.now();
  for (;;) {
    const v = await fn();
    if (v) return v as T;
    if (Date.now() - start > timeoutMs) throw new Error(`timed out after ${timeoutMs} ms waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 200));
  }
}
