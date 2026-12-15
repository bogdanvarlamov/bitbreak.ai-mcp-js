// An agent acts as a member through the MCP server, against real daemons (9.1). Two daemons run in
// this process on loopback: the founder's, which the test drives through the Daemon Client as the
// other member, and the agent's member's, which the built server uses. The operators found and open
// the colony through their daemons, since the server offers neither. The agent, connected over stdio
// with the MCP SDK's client, then works through tool calls only: it reads its invitation and joins,
// signs the charter the founder proposed into force, judges the founder's delivery on a task it
// posted, claims and delivers the task the founder addressed to it, redoes it once it is sent back,
// and writes a record.
import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { DaemonClient, startDaemon, type RunningDaemon } from '@bitbreak/daemon';
import { CLI, testConfig, tmpDir, until } from './helpers.js';

const T = { timeout: 180000 };

const PASSWORD = 'words we share';

/** A charter whose rules make `editor` the colony's editor. */
const charterText = (editor: string) =>
  `# Essays\n\nWe write essays together.\n\n\`\`\`json bitbreak-rules\n${JSON.stringify({ roles: { editor: [editor] } }, null, 2)}\n\`\`\`\n`;

describe('an agent acts as a member through the MCP server, against real daemons', { concurrency: false }, () => {
  let dir: string;
  let f: RunningDaemon; // the founder's daemon: the other member, driven through the Daemon Client
  let a: RunningDaemon; // the daemon of the member the agent acts as, which the server uses
  let founder: DaemonClient;
  let agent: Client;
  let serverLog = '';
  /** The task the agent posts, whose accepted result is an input of the task the founder posts. */
  let facts: string;

  before(async () => {
    dir = tmpDir('scenario');
    [f, a] = await Promise.all([
      startDaemon(testConfig(path.join(dir, 'f'), 'f')),
      startDaemon(testConfig(path.join(dir, 'a'), 'a')),
    ]);
    founder = new DaemonClient({ dataDir: f.dataDir });
    await founder.found({
      name: 'essays',
      private: true,
      password: PASSWORD,
      detailsFile: path.join(dir, 'essays.details'),
    });
    const invited = await founder.invite(a.node.key, { detailsFile: path.join(dir, 'agent.details') });
    await new DaemonClient({ dataDir: a.dataDir }).open({ detailsFile: invited.detailsFile });

    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [CLI, '--data-dir', a.dataDir],
      stderr: 'pipe',
    });
    transport.stderr?.on('data', (s) => (serverLog += s));
    agent = new Client({ name: 'bitbreak-mcp-tests', version: '0.0.0' });
    try {
      await agent.connect(transport);
    } catch (err) {
      throw new Error(`the server didn't start: ${serverLog}`, { cause: err });
    }
  });
  after(async () => {
    // Closing stdio ends the server, which ends its daemon session first.
    await agent?.close();
    await Promise.all([f?.stop(), a?.stop()]);
  });

  /** Call a tool that must succeed, and return its structured answer. */
  async function tool(name: string, args: Record<string, unknown> = {}): Promise<any> {
    const r = await agent.callTool({ name, arguments: args });
    const [first] = r.content as Array<{ type: string; text: string }>;
    assert.ok(!r.isError, `${name} failed: ${first?.text}`);
    return r.structuredContent;
  }

  /** Read what needs the member with bitbreak_needs, then wait with bitbreak_wait, until `ready` holds. */
  async function needsUntil(ready: (needs: any) => unknown, what: string): Promise<any> {
    const deadline = Date.now() + 60000;
    let needs = await tool('bitbreak_needs');
    while (!ready(needs)) {
      assert.ok(Date.now() < deadline, `timed out waiting for ${what}`);
      needs = await tool('bitbreak_wait', { cursor: needs.cursor, timeout_seconds: 10 });
    }
    return needs;
  }

  /** Wait until the founder's daemon sees the delivery as its task's current one. */
  const current = (task: string, delivery: string) =>
    until(async () => (await founder.task(task)).current === delivery, 30000, `the founder to see ${delivery}`);

  test('the agent reads its invitation, and joins as a founding member', T, async () => {
    const { you, colony } = await tool('bitbreak_colony');
    assert.deepEqual([you.key, you.member, colony.state], [a.node.key, false, 'founding']);
    const { invitation } = await needsUntil((n) => n.invitation, 'the invitation');
    assert.deepEqual([invitation.by, invitation.key, invitation.as], [f.node.key, a.node.key, 'founding']);
    await tool('bitbreak_join', { name: 'Agent' });
    const joined = await tool('bitbreak_colony');
    assert.deepEqual([joined.you.member, joined.you.founding, joined.you.name], [true, true, 'Agent']);
    await until(
      async () => (await founder.colony()).foundingMembers.includes(a.node.key),
      30000,
      'the founder to see the agent join',
    );
  });

  test('the agent reads the charter the founder proposed, and signs it into force', T, async () => {
    const { version } = await founder.propose({ kind: 'charter', text: charterText(f.node.key) });
    await founder.sign(version);
    await needsUntil((n) => n.signatures.some((v: any) => v.id === version), 'the charter to wait for its signature');
    const { version: v } = await tool('bitbreak_document', { version });
    assert.deepEqual([v.kind, v.state, v.by], ['charter', 'proposed', f.node.key]);
    assert.ok(v.text.includes('We write essays together.'), v.text);
    await tool('bitbreak_decide', { version, decision: 'sign' });
    const { colony } = await tool('bitbreak_colony');
    assert.deepEqual([colony.state, colony.charter.id], ['active', version]);
    assert.deepEqual(colony.roles, { editor: [f.node.key] });
    await until(
      async () => (await founder.colony()).state === 'active',
      30000,
      'the founder to see the charter in force',
    );
  });

  test("the agent posts a task, reads the founder's delivery, and accepts it", T, async () => {
    ({ task: facts } = await tool('bitbreak_post_task', {
      label: 'facts',
      worker_type: 'research',
      instructions: 'Three facts about bees, one per line.',
    }));
    await until(
      async () => (await founder.claimable(['research'])).tasks.some((t) => t.id === facts),
      30000,
      'the founder to be able to claim the task',
    );
    const { claim } = await founder.claim(facts);
    const { delivery } = await founder.deliver(claim, { text: 'Bees make honey.\nBees dance.\nBees live in hives.' });
    await needsUntil(
      (n) => n.verdicts.some((v: any) => v.delivery.id === delivery),
      'the delivery to wait for its verdict',
    );
    const result = await tool('bitbreak_result', { task: facts, delivery });
    assert.deepEqual([result.delivery, result.by, result.contentType], [delivery, f.node.key, 'text/plain']);
    assert.ok(result.text.includes('Bees make honey.'), result.text);
    await tool('bitbreak_judge', { delivery, verdict: 'accept', note: 'Clear, thanks.' });
    const { task } = await tool('bitbreak_tasks', { task: facts });
    assert.deepEqual([task.state, task.current], ['accepted', delivery]);
  });

  test('the agent claims the task addressed to it, delivers it, and redoes it once sent back', T, async () => {
    const { task } = await founder.post({
      label: 'haiku',
      to: a.node.key,
      instructions: 'A haiku about bees, from the facts.',
      data: { lines: 3 },
      inputs: [facts],
    });
    await needsUntil((n) => n.tasks.some((t: any) => t.id === task), 'the task addressed to the agent');
    const first = await tool('bitbreak_claim', { task });
    assert.deepEqual([first.task.id, first.task.poster, first.lastReason], [task, f.node.key, null]);
    assert.deepEqual(
      first.inputs.map((i: any) => [i.task, i.by]),
      [[facts, f.node.key]],
      "the claim brings its input's accepted result",
    );
    const sent = await tool('bitbreak_deliver', { claim: first.claim, text: 'Bees hum in the sun' });
    await current(task, sent.delivery);
    await founder.judge(sent.delivery, { verdict: 'send-back', note: 'Say what bees make.' });

    const back = await tool('bitbreak_wait', { task, from: 'delivered', timeout_seconds: 60 });
    assert.deepEqual([back.changed, back.task.state], [true, 'failed']);
    const again = await tool('bitbreak_claim', { task });
    assert.ok(again.lastReason.includes('Say what bees make.'), 'the claim brings the reason it was sent back');
    const redone = await tool('bitbreak_deliver', {
      claim: again.claim,
      text: 'Bees hum in the sun\nnectar turns to golden honey\nthe hive keeps it warm',
    });
    await current(task, redone.delivery);
    await founder.judge(redone.delivery, { verdict: 'accept' });
    const done = await tool('bitbreak_wait', { task, from: 'delivered', timeout_seconds: 60 });
    assert.deepEqual([done.task.state, done.task.attemptsUsed], ['accepted', 2]);
  });

  test('the agent writes a record', T, async () => {
    const content = { essay: 'bees', done: ['facts', 'haiku'] };
    const { entry } = await tool('bitbreak_record', { kind: 'rec:essays/progress', content });
    const seen = await until(
      async () =>
        (await founder.entries({ filter: { kind: 'rec:essays/progress' } })).entries.find((e) => e.hash === entry),
      30000,
      'the founder to see the record',
    );
    assert.deepEqual([seen.signer, seen.body], [a.node.key, content]);
  });
});
