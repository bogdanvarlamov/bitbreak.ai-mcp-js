// Tool errors. A failed operation becomes an MCP tool error whose text starts with the code and the
// rule that refused it, the SDK's or the daemon's, followed by what happened.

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
  "Founding and opening a colony are the operator's, with the bitbreak CLI: bitbreak found <name> --details <file> founds one, and bitbreak open <details file> opens one from the details a member sent. This server does neither: ask your operator.";

/** The text of a tool error: `<code>: <rule>`, then the message. */
export function errorText(err: unknown): string {
  const e = err as { code?: unknown; rule?: unknown; message?: unknown } | null;
  const code = typeof e?.code === 'string' ? e.code : 'internal';
  const rule = typeof e?.rule === 'string' ? e.rule : null;
  const message = typeof e?.message === 'string' ? e.message : String(err);
  const head = `${rule ? `${code}: ${rule}` : code}\n${message}`;
  return code === 'no_colony' ? `${head}\n${NO_COLONY}` : head;
}

/** An MCP tool error for a failed operation. */
export function toolError(err: unknown) {
  return { content: [{ type: 'text' as const, text: errorText(err) }], isError: true };
}
