// Tool errors. A failed operation becomes an MCP tool error whose text is the code and the rule that
// refused it, the SDK's or the daemon's, then what happened, then one sentence on what the agent
// can do next (7.1).

/** A refusal of the server's own, with a code and a rule like the daemon's. */
export class ToolError extends Error {
  constructor(
    readonly code: string,
    readonly rule: string | null,
    message: string,
  ) {
    super(message);
    this.name = 'ToolError';
  }
}

/** What to tell an agent that needs a colony the node doesn't hold yet (6.2). */
export const NO_COLONY =
  "Founding a colony and redeeming a ticket are the operator's, with the bitbreak CLI: bitbreak found <name> [--private] founds one, and bitbreak open <ticket file> redeems the ticket a member sent and opens its colony. This server does neither: ask your operator.";

/** The next step for each code. */
const NEXT: Record<string, string> = {
  not_allowed: "The charter doesn't let this member do it: read the rules in bitbreak_colony.",
  wrong_state: 'The task or version has moved on: read it again with bitbreak_tasks or bitbreak_document.',
  claimed: 'Another member holds the task until the given time: pick another task.',
  checks_failed: "The delivery fails the task's checks: send it back with the failed checks as the note.",
  invalid_reference:
    'An id in the call names nothing it can in this colony: copy ids from what the tools answered, never from memory.',
  not_found: 'Nothing in this colony has that id: copy it from bitbreak_tasks, bitbreak_needs or bitbreak_document.',
  invalid_rules:
    "The charter's json bitbreak-rules block can't be read: fix it as the message says, and propose the version again.",
  bad_request: 'The call is malformed: correct it as the message says, and call again.',
  block_not_found:
    'No reachable node sent the block in time: the node that holds it may be offline, so try again later.',
  no_colony: NO_COLONY,
  no_daemon: 'The daemon is not running: ask your operator to start it with bitbreak daemon.',
  version_mismatch: 'The daemon is on another version line: the operator must upgrade one of them.',
  unauthorized:
    'The daemon refused the access token, perhaps after a restart: call again, and if it fails again, ask your operator to restart the MCP server.',
  no_content_key:
    'This node has no content key for that epoch yet: a keyholder must be online to grant it one. Try again later.',
  internal: "The daemon or this server failed: your operator can read why in the daemon's log. Try again later.",
};

/** Next steps for rules that say more than their code. */
const NEXT_BY_RULE: Record<string, string> = {
  'not-a-member': 'Only members can do this: join first with bitbreak_join.',
  'not-admitted':
    'No member has admitted this key: your operator redeems a ticket with bitbreak open <ticket file>, and the inviter approves it.',
  removed: 'This member was removed from the colony: it can no longer write. Ask your operator.',
  'admission-pending':
    'The admission request waits for the inviter to approve it: your operator follows it with bitbreak open.',
  'not-claimant': 'Only the member that made the claim can act on it: use the claim id bitbreak_claim answered.',
  'not-addressee': 'The task is addressed to another member or role: pick another task.',
  'inputs-not-ready':
    "Not all of the task's inputs are accepted yet: wait for them with bitbreak_wait, or pick another task.",
  'already-claimed': 'You hold a claim on the task already: deliver, fail or release it.',
  'claim-ended': 'The claim has ended: claim the task again if it is still claimable.',
  'label-taken': 'You have a task with that label already: choose another label.',
  'no-attempts': 'The task has no attempts left: its poster can replace it or withdraw it.',
  'already-decided': 'You have decided on this version already, and a decision is final.',
  'secret-file': "Choose another file: this one holds the colony's secrets, which must never go into the log.",
  'network-path': 'Name the file by its path on a local drive, not through a network share or a device path.',
};

const OTHER = 'Ask your operator if it keeps happening.';

/** The next step for a refusal: by its rule, else by its code. */
export function nextStep(code: string, rule: string | null): string {
  return (rule !== null && NEXT_BY_RULE[rule]) || NEXT[code] || OTHER;
}

/** The text of a tool error: `<code>: <rule>`, then the message, then the next step. */
export function errorText(err: unknown): string {
  const e = err as { code?: unknown; rule?: unknown; message?: unknown } | null;
  const code = typeof e?.code === 'string' ? e.code : 'internal';
  const rule = typeof e?.rule === 'string' ? e.rule : null;
  const message = typeof e?.message === 'string' ? e.message : String(err);
  return `${rule ? `${code}: ${rule}` : code}\n${message}\n${nextStep(code, rule)}`;
}

/** An MCP tool error for a failed operation. */
export function toolError(err: unknown) {
  return { content: [{ type: 'text' as const, text: errorText(err) }], isError: true };
}
