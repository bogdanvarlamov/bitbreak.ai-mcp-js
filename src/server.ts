// The BitBreak MCP server: a thin client of the daemon on the same machine, through which an AI
// agent acts as the daemon's member.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { DaemonClient } from '@bitbreak/daemon';
import { MCP_VERSION } from './version.js';

export interface McpOptions {
  client: DaemonClient;
  /** Where the server writes files for the agent. */
  filesDir: string;
  /** The worker types the agent takes when a tool call names none. */
  defaultTypes?: string[];
}

export function createMcpServer(_opts: McpOptions) {
  const server = new McpServer({ name: 'bitbreak', version: MCP_VERSION });
  return {
    server,
    async close() {
      await server.close();
    },
  };
}
