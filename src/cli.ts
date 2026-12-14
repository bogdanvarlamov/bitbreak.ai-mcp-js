#!/usr/bin/env node
// bitbreak-mcp (also `bitbreak mcp`): a stdio MCP server for a running bitbreak daemon.
import path from 'node:path';
import { parseArgs } from 'node:util';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { DaemonClient, DaemonClientError, isMainModule, resolveDataDir } from '@bitbreak/daemon';
import { startMcpServer } from './server.js';
import { LINE, MCP_VERSION, versionLine } from './version.js';

const HELP = `bitbreak-mcp [--data-dir <dir>] [--types a,b] [--files-dir <dir>]

Runs an MCP server on stdio for the bitbreak daemon that uses <dir> (default: BITBREAK_DATA_DIR or
./bitbreak-data). The daemon must already be running, of the same version line as this server.
--types sets the worker types the agent takes when a tool call names none. The server writes files
for the agent to --files-dir (default: <data dir>/mcp-files), and creates it when it is missing.`;

export async function main(argv = process.argv.slice(2)) {
  const { values } = parseArgs({
    args: argv,
    options: {
      'data-dir': { type: 'string' },
      types: { type: 'string' },
      'files-dir': { type: 'string' },
      help: { type: 'boolean' },
    },
  });
  if (values.help) {
    // stdout is the MCP channel, so everything else goes to stderr.
    console.error(HELP);
    return;
  }
  const dataDir = resolveDataDir(values['data-dir']);
  const client = new DaemonClient({ dataDir });
  let mcp: Awaited<ReturnType<typeof startMcpServer>>;
  try {
    mcp = await startMcpServer({
      client,
      filesDir: path.resolve(values['files-dir'] || path.join(dataDir, 'mcp-files')),
      defaultTypes: (values.types || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    });
  } catch (e) {
    console.error(`bitbreak-mcp: ${await startFailure(e, client)}`);
    process.exit(1);
  }
  const transport = new StdioServerTransport();
  // When the agent's host goes away, end the daemon session, so that the daemon stops renewing the
  // agent's claims.
  const shutdown = () => {
    mcp.close().finally(() => process.exit(0));
  };
  process.stdin.on('close', shutdown);
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  await mcp.server.connect(transport);
}

/** Why the server can't start, and what to start or upgrade (1.2). */
async function startFailure(err: unknown, client: DaemonClient): Promise<string> {
  const message = (err as any)?.message ?? String(err);
  if (!(err instanceof DaemonClientError && err.code === 'version_mismatch')) return message;
  // The daemon reports its version without the token or the check: say which of the two is older.
  const daemon = await client.health().then(
    (h) => h.daemon,
    () => null,
  );
  if (!daemon || !/^\d+\.\d+/.test(daemon)) return message;
  const theirs = versionLine(daemon);
  const older = compareLines(theirs, LINE) < 0 ? 'the daemon' : 'bitbreak-mcp';
  return `the daemon on ${client.dataDir} is ${daemon}, of the ${theirs} line, and bitbreak-mcp is ${MCP_VERSION}, of the ${LINE} line: upgrade ${older}, so that both are of one version line`;
}

function compareLines(a: string, b: string): number {
  const [am, an] = a.split('.').map(Number);
  const [bm, bn] = b.split('.').map(Number);
  return am - bm || an - bn;
}

if (isMainModule(import.meta.url)) {
  main().catch((e) => {
    console.error(`bitbreak-mcp: ${e.message}`);
    process.exit(1);
  });
}
