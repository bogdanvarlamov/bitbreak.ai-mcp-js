// Tool errors: the code and the rule, what happened, and one sentence on what to do next.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { DaemonClientError } from '@bitbreak/daemon';
import { NO_COLONY, ToolError, errorText, nextStep, toolError } from '../src/errors.js';

const lines = (err: unknown) => errorText(err).split('\n');

describe('tool errors', () => {
  test('a refusal reads as its code and rule, its message, and the next step', () => {
    const err = new DaemonClientError('not_allowed', "this member is not the task's judge", {
      rule: 'not-judge',
      status: 403,
    });
    assert.deepEqual(lines(err), [
      'not_allowed: not-judge',
      "this member is not the task's judge",
      "The charter doesn't let this member do it: read the rules in bitbreak_colony.",
    ]);
    assert.deepEqual(toolError(err), { content: [{ type: 'text', text: errorText(err) }], isError: true });
  });

  test('the next steps of the codes agents meet most', () => {
    const claimed = new DaemonClientError(
      'claimed',
      "03b2 holds the task until 2026-12-14T10:00:00.000Z by this node's clock",
      {
        rule: 'lease-live',
      },
    );
    assert.deepEqual(lines(claimed), [
      'claimed: lease-live',
      "03b2 holds the task until 2026-12-14T10:00:00.000Z by this node's clock",
      'Another member holds the task until the given time: pick another task.',
    ]);
    assert.match(
      errorText(
        new DaemonClientError('checks_failed', 'min_chars (2 characters, at least 5)', { rule: 'checks-failed' }),
      ),
      /\nThe delivery fails the task's checks: send it back with the failed checks as the note\.$/,
    );
    assert.match(
      errorText(new DaemonClientError('wrong_state', 'the task is accepted', { rule: 'wrong-state' })),
      /\nThe task or version has moved on: read it again with bitbreak_tasks or bitbreak_document\.$/,
    );
    assert.match(
      errorText(new DaemonClientError('version_mismatch', 'the daemon is 0.4.0', { rule: 'version-line' })),
      /\nThe daemon is on another version line: the operator must upgrade one of them\.$/,
    );
  });

  test("without a colony, the agent learns that founding and redeeming a ticket are the operator's, with the CLI", () => {
    const text = errorText(new DaemonClientError('no_colony', 'this node holds no colony yet', { rule: 'no-colony' }));
    assert.ok(text.endsWith(NO_COLONY));
    assert.match(NO_COLONY, /bitbreak found <name> \[--private\]/);
    assert.match(NO_COLONY, /bitbreak open <ticket file>/);
    assert.doesNotMatch(NO_COLONY, /password|details|network key/);
  });

  test('membership and content-key refusals say what to do next', () => {
    assert.match(
      errorText(new DaemonClientError('no_content_key', 'no content key', { rule: 'no-content-key' })),
      /\nThis node has no content key for that epoch yet: a keyholder must be online/,
    );
    assert.match(nextStep('not_allowed', 'not-admitted'), /bitbreak open <ticket file>/);
    assert.match(nextStep('not_allowed', 'removed'), /removed from the colony/);
    assert.match(nextStep('wrong_state', 'admission-pending'), /approve/);
    assert.equal(nextStep('wrong_password', null), 'Ask your operator if it keeps happening.', 'no password hint');
    assert.equal(nextStep('not_allowed', 'not-invited'), nextStep('not_allowed', null), 'no not-invited hint');
  });

  test('a rule can say more than its code', () => {
    assert.equal(nextStep('not_allowed', 'not-a-member'), 'Only members can do this: join first with bitbreak_join.');
    assert.equal(nextStep('not_allowed', 'not-allowed'), nextStep('not_allowed', null));
    assert.match(nextStep('wrong_state', 'inputs-not-ready'), /bitbreak_wait/);
  });

  test("the server's own refusals, unknown codes and errors without a code", () => {
    assert.deepEqual(lines(new ToolError('bad_request', 'text-or-file', 'deliver text or a file')), [
      'bad_request: text-or-file',
      'deliver text or a file',
      'The call is malformed: correct it as the message says, and call again.',
    ]);
    assert.deepEqual(lines(new DaemonClientError('daemon_running', 'another daemon runs')).slice(1), [
      'another daemon runs',
      'Ask your operator if it keeps happening.',
    ]);
    assert.equal(lines(new DaemonClientError('daemon_running', 'x'))[0], 'daemon_running', 'no rule, no colon');
    assert.deepEqual(lines(new Error('socket hang up')), [
      'internal',
      'socket hang up',
      "The daemon or this server failed: your operator can read why in the daemon's log. Try again later.",
    ]);
    assert.equal(lines('a thrown string')[1], 'a thrown string');
  });
});
