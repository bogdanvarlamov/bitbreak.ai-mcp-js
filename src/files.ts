// The files dir: where the server writes files for the agent, such as results, blocks and the
// ticket files of its invitations (1.5). Also the files the agent names for the server to read: never
// a ticket file or a file in the daemon's data dir, which hold the member's keys and the colony's
// secrets (encryption.key, admit.key, libp2p.key, control.token, the keystore).
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { MAX_BODY_BYTES } from '@bitbreak/daemon';
import { ToolError } from './errors.js';

/** File extensions by media type, for the files the server saves. */
const EXTENSIONS: Record<string, string> = {
  'text/plain': 'txt',
  'text/markdown': 'md',
  'text/html': 'html',
  'text/csv': 'csv',
  'application/json': 'json',
  'application/pdf': 'pdf',
  'application/zip': 'zip',
  'application/x-subrip': 'srt',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
  'audio/mpeg': 'mp3',
  'audio/wav': 'wav',
  'video/mp4': 'mp4',
  'application/octet-stream': 'bin',
};

/** Media types by file extension, for the files the agent delivers. */
const TYPES: Record<string, string> = {
  ...Object.fromEntries(Object.entries(EXTENSIONS).map(([type, ext]) => [ext, type])),
  jpeg: 'image/jpeg',
  htm: 'text/html',
  markdown: 'text/markdown',
};

const mediaType = (contentType: string) => contentType.split(';')[0].trim().toLowerCase();

/** The extension of a file saved with this content type. */
export const extensionOf = (contentType: string) => EXTENSIONS[mediaType(contentType)] ?? 'bin';

/** The content type of a file, from its extension. */
export const contentTypeOf = (file: string) =>
  TYPES[path.extname(file).slice(1).toLowerCase()] ?? 'application/octet-stream';

/** A name that is safe as a file name: no separators, no leading dot. */
const safeName = (name: string) =>
  name
    .replace(/[^\w.-]/g, '_')
    .replace(/^\./, '_')
    .slice(0, 120) || 'file';

/** Whether `file` is `dir` or inside it. */
function inside(file: string, dir: string): boolean {
  const rel = path.relative(dir, file);
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel));
}

/**
 * Whether a path is on a local drive. On Windows, a path that starts with \\ names a network share
 * or a device, such as \\localhost\C$\..., which can lead into the data dir by a route the checks
 * can't follow.
 */
const local = (p: string) => process.platform !== 'win32' || !p.startsWith('\\\\');

/** The real path of a file, or of the nearest directory above it that exists. */
function realPath(p: string): string {
  try {
    return fs.realpathSync.native(p);
  } catch {
    const parent = path.dirname(p);
    return parent === p ? p : path.join(realPath(parent), path.basename(p));
  }
}

export class FilesDir {
  constructor(
    readonly dir: string,
    /** The daemon's data dir, which holds the member's keys and the daemon's access token. */
    readonly dataDir: string,
  ) {}

  /** Create the files dir when it is missing; on Linux and macOS, readable only by the operator's account. */
  ensure() {
    fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
  }

  /** Save content as `<name>.<extension from the content type>` in `dir`, and return its path. */
  save(name: string, contentType: string, bytes: Uint8Array, dir = this.dir): string {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const file = path.join(dir, `${safeName(name)}.${extensionOf(contentType)}`);
    fs.writeFileSync(file, bytes);
    return file;
  }

  /**
   * Save a delivery's result as `<delivery id>/<label>.<extension from the content type>`, and return
   * its path. Labels are unique only among one poster's tasks, and a task can have many deliveries,
   * so each delivery gets a directory of its own.
   */
  saveResult(r: { delivery: string; contentType: string; data: Uint8Array }, label: string): string {
    return this.save(label, r.contentType, r.data, path.join(this.dir, safeName(r.delivery)));
  }

  /**
   * Where a new invitation's ticket file goes: the daemon writes it, readable only by the operator's
   * account. A ticket isn't for a key, so the name is the time and a random part, new for each one.
   */
  ticketFile(): string {
    this.ensure();
    const time = new Date().toISOString().replace(/[-:.]/g, '');
    return path.join(this.dir, `ticket-${time}-${randomBytes(4).toString('hex')}.ticket`);
  }

  /**
   * Read a file the agent names, for a delivery, a proposal or a block. Refuses ticket files and
   * everything in the data dir, which hold the member's keys and the colony's secrets, so that a manipulated agent can't
   * put them in the log, and files larger than the daemon takes. The files dir's files are exempt
   * only when the files dir is strictly inside the data dir, as it is by default: one that is the
   * data dir, or holds it, would exempt the secrets too. On Windows, network and device paths are
   * refused too.
   */
  read(file: string): { path: string; bytes: Buffer } {
    const resolved = path.resolve(file);
    // A network path is refused before it is resolved, so that the server never connects to its host.
    const p = local(resolved) ? realPath(resolved) : resolved;
    const refuse = (rule: string, why: string) => new ToolError('not_allowed', rule, `${p} ${why}`);
    if (!local(p))
      throw refuse('network-path', "is a network or device path, which can lead into the daemon's data dir");
    if (/\.ticket$/i.test(p)) throw refuse('secret-file', "is a ticket file: it holds the ticket's secret");
    const data = realPath(this.dataDir);
    const own = realPath(this.dir);
    const exempt = inside(own, data) && !inside(data, own) && inside(p, own);
    if (inside(p, data) && !exempt)
      throw refuse(
        'secret-file',
        "is in the daemon's data dir, which holds the member's keys and the daemon's access token",
      );
    let st: fs.Stats;
    try {
      st = fs.statSync(p);
    } catch (err: any) {
      throw new ToolError('bad_request', 'file-unreadable', `can't read ${p}: ${err.code ?? err.message}`);
    }
    if (!st.isFile()) throw new ToolError('bad_request', 'file-unreadable', `${p} isn't a file`);
    if (st.size > MAX_BODY_BYTES)
      throw new ToolError('bad_request', 'file-too-large', `${p} has ${st.size} bytes, more than ${MAX_BODY_BYTES}`);
    return { path: p, bytes: fs.readFileSync(p) };
  }
}
