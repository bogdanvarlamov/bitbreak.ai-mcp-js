// The daemon session of one MCP connection. The server opens it at start and pings it every third
// of its time to live; the daemon renews the claims made in it while it lives, and stops renewing
// them soon after the agent goes away and the server ends it (1.3, 1.4).
import { DaemonClientError, type DaemonClient, type Session } from '@bitbreak/daemon';

/** A session the daemon no longer knows: its time to live passed, or the daemon restarted. */
const isGone = (err: unknown) =>
  err instanceof DaemonClientError && err.code === 'not_found' && err.rule === 'unknown-session';

export class AgentSession {
  private timer: NodeJS.Timeout | null = null;
  private replacing: Promise<Session> | null = null;
  private ended = false;

  private constructor(
    private readonly client: DaemonClient,
    private current: Session,
  ) {
    this.schedule();
  }

  static async open(client: DaemonClient): Promise<AgentSession> {
    return new AgentSession(client, await client.openSession());
  }

  /** The session's id. */
  get id(): string {
    return this.current.id;
  }

  /**
   * Run `fn` in the session. If the daemon no longer knows the session, a new one takes its place
   * and `fn` runs again in it, so that the agent's claims are always made in a live session.
   */
  async use<T>(fn: (session: string) => Promise<T>): Promise<T> {
    const id = this.current.id;
    try {
      return await fn(id);
    } catch (err) {
      if (!isGone(err)) throw err;
      return fn((await this.replace(id)).id);
    }
  }

  /** End the session: the daemon stops renewing its claims now. */
  async end(): Promise<void> {
    this.ended = true;
    if (this.timer) clearInterval(this.timer);
    await this.client.endSession(this.current.id).catch(() => {});
  }

  private schedule() {
    if (this.timer) clearInterval(this.timer);
    this.timer = setInterval(() => void this.ping(), Math.max(1000, Math.floor(this.current.ttlMs / 3)));
    this.timer.unref();
  }

  private async ping() {
    const id = this.current.id;
    try {
      await this.client.ping(id);
    } catch (err) {
      // A daemon that is away for a moment is pinged again on the next tick.
      if (isGone(err)) await this.replace(id).catch(() => {});
    }
  }

  /** Open a new session in place of `old`, once, however many callers find it gone. */
  private replace(old: string): Promise<Session> {
    if (this.ended) return Promise.reject(new Error('the MCP connection has ended'));
    if (this.current.id !== old) return Promise.resolve(this.current);
    this.replacing ??= this.client
      .openSession()
      .then((s) => {
        this.current = s;
        if (this.ended) void this.client.endSession(s.id).catch(() => {});
        else this.schedule();
        return s;
      })
      .finally(() => (this.replacing = null));
    return this.replacing;
  }
}
