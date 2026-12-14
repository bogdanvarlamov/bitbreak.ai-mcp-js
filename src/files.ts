// The files dir: where the server writes files for the agent, such as results, blocks and
// invitation details files (1.5).
import fs from 'node:fs';

export class FilesDir {
  constructor(readonly dir: string) {}

  /** Create the files dir when it is missing; on Linux and macOS, readable only by the operator's account. */
  ensure() {
    fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
  }
}
