// The BitBreak MCP server: a thin client of the daemon on the same machine, through which an AI
// agent acts as the daemon's member. At start it finds the daemon from its data dir and checks its
// version line, reads the ontology for the server instructions, and opens the connection's daemon
// session. It never founds a colony or redeems a ticket, never admits or removes a member, and never
// handles a ticket's secret or a content key.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { DaemonClient } from '@bitbreak/daemon';
import type { Key } from '@bitbreak/sdk';
import { errorText } from './errors.js';
import { FilesDir } from './files.js';
import { serverInstructions } from './instructions.js';
import { AgentSession } from './session.js';
import { marked } from './third-party.js';
import { registerTools } from './tools.js';
import { MCP_VERSION } from './version.js';

export interface McpOptions {
  client: DaemonClient;
  /** Where the server writes files for the agent. Created when it is missing. */
  filesDir: string;
  /** The worker types the agent takes when a tool call names none. */
  defaultTypes?: string[];
}

/** What the tools and resources share. */
export interface ServerContext {
  client: DaemonClient;
  /** The member key the agent acts as. */
  me: Key;
  session: AgentSession;
  files: FilesDir;
  defaultTypes: string[];
}

export interface BitbreakMcp {
  server: McpServer;
  /** The connection's daemon session. */
  session: AgentSession;
  /** End the daemon session and close the server. */
  close(): Promise<void>;
}

/**
 * Start the server for one connection: check the daemon's version line, create the files dir,
 * build the instructions, and open the daemon session. Fails with the Daemon Client's `no_daemon`
 * or `version_mismatch` when there is no daemon of this version line on the data dir.
 */
export async function startMcpServer(opts: McpOptions): Promise<BitbreakMcp> {
  const { client } = opts;
  await client.connect();
  const files = new FilesDir(opts.filesDir, client.dataDir);
  files.ensure();
  const [{ key }, ontology] = await Promise.all([client.key(), client.ontology()]);
  const session = await AgentSession.open(client);
  const server = new McpServer(
    { name: 'bitbreak', version: MCP_VERSION },
    { instructions: serverInstructions(ontology.text) },
  );
  const ctx: ServerContext = { client, me: key, session, files, defaultTypes: opts.defaultTypes ?? [] };
  registerResources(server, ctx);
  registerTools(server, ctx);
  let closing: Promise<void> | null = null;
  return {
    server,
    session,
    close: () =>
      (closing ??= (async () => {
        await session.end();
        await server.close();
      })()),
  };
}

// ---- resources ------------------------------------------------------------------------------------

/** Read a resource's text; a refusal reads as a tool error does. */
async function readText(read: () => Promise<string>): Promise<string> {
  try {
    return await read();
  } catch (err) {
    throw new Error(errorText(err), { cause: err });
  }
}

function registerResources(server: McpServer, ctx: ServerContext) {
  server.registerResource(
    'ontology',
    'bitbreak://ontology',
    {
      title: 'BitBreak ontology',
      description:
        'The ontology the colony follows: what colonies, members, tasks and documents are, and the rules for members.',
      mimeType: 'text/markdown',
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: 'text/markdown',
          text: await readText(async () => (await ctx.client.ontology()).text),
        },
      ],
    }),
  );
  server.registerResource(
    'charter',
    'bitbreak://charter',
    {
      title: 'The charter in force',
      description:
        "The colony's charter in force, with its version, the member that proposed it and the members that signed it. Its text is in a third-party block unless this member proposed it.",
      mimeType: 'text/markdown',
    },
    async (uri) => ({
      contents: [{ uri: uri.href, mimeType: 'text/markdown', text: await readText(() => charterText(ctx)) }],
    }),
  );
}

/** The charter in force, naming its proposer and its signers, with its text marked as third-party content. */
async function charterText(ctx: ServerContext): Promise<string> {
  const colony = await ctx.client.colony();
  const v = colony.charter;
  if (!v)
    return `No charter is in force yet: the colony is ${colony.state}. Find the proposed versions in bitbreak_colony, and read them with bitbreak_document.`;
  return marked({ me: ctx.me, roles: colony.roles }, (m) => {
    const signers = v.signs.length ? v.signs.join(', ') : 'nobody';
    return `The charter in force: version ${v.id}, proposed by ${v.by}, signed by ${signers}.\n\n${m.wrap(v.by, v.text)}`;
  });
}
