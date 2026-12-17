// Versions. The SDK, the daemon and the MCP server share one version line: every 0.3.x release of
// one works with every 0.3.x release of the others.
import fs from 'node:fs';

/** This package's version, from its package.json. */
export const MCP_VERSION: string = JSON.parse(
  fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
).version;

/** The version line of a version, its major and minor: `0.3` for 0.3.1. */
export function versionLine(version: string): string {
  const [major, minor] = version.split('.');
  return `${major}.${minor}`;
}

/** This server's version line, which the daemon's must equal. */
export const LINE = versionLine(MCP_VERSION);
