// The files dir: results saved apart, and the files the agent names that the server refuses to
// read, because they hold the colony's secrets or can lead to them.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, test } from 'node:test';
import { ToolError, errorText } from '../src/errors.js';
import { FilesDir } from '../src/files.js';

let root: string;
let data: string;
let secret: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'bitbreak-mcp-files-'));
  data = path.join(root, 'bitbreak-data');
  fs.mkdirSync(path.join(data, 'orbitdb', 'keystore'), { recursive: true });
  secret = path.join(data, 'colony.secret.json');
  fs.writeFileSync(secret, '{"networkKey":"k","password":"p"}');
  fs.writeFileSync(path.join(data, 'control.token'), 'token');
  fs.writeFileSync(path.join(data, 'orbitdb', 'keystore', 'key'), 'private key');
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

/** The rule that refuses a read, or null when the file is read. */
function refusal(files: FilesDir, file: string): string | null {
  try {
    files.read(file);
    return null;
  } catch (err) {
    assert.ok(err instanceof ToolError, String(err));
    return err.rule;
  }
}

const result = (delivery: string, text: string) => ({
  delivery,
  contentType: 'application/pdf',
  data: Buffer.from(text),
});

describe('files dir', () => {
  test('two results with one label get their own paths, each with its own bytes', () => {
    const files = new FilesDir(path.join(data, 'mcp-files'), data);
    const ada = files.saveResult(result('zdpuDeliveryOfAda', "Ada's report"), 'report');
    const bea = files.saveResult(result('zdpuDeliveryOfBea', "Bea's report"), 'report');
    assert.notEqual(ada, bea);
    assert.equal(path.basename(ada), 'report.pdf');
    assert.equal(path.basename(bea), 'report.pdf');
    assert.equal(fs.readFileSync(ada, 'utf8'), "Ada's report");
    assert.equal(fs.readFileSync(bea, 'utf8'), "Bea's report");
    assert.equal(files.saveResult(result('zdpuDeliveryOfAda', "Ada's report"), 'report'), ada, 'fetched again');
  });

  test('by default, saved files and files outside the data dir are read; the data dir and details files are not', () => {
    const files = new FilesDir(path.join(data, 'mcp-files'), data);
    const saved = files.saveResult(result('zdpuDelivery', 'pdf'), 'report');
    assert.equal(files.read(saved).bytes.toString(), 'pdf');
    const essay = path.join(root, 'essay.md');
    fs.writeFileSync(essay, '# Bees');
    assert.equal(files.read(essay).bytes.toString(), '# Bees');
    assert.equal(refusal(files, secret), 'secret-file');
    assert.equal(refusal(files, path.join(data, 'control.token')), 'secret-file');
    const details = files.detailsFile('02' + 'ab'.repeat(32));
    fs.writeFileSync(details, 'the colony details');
    assert.equal(refusal(files, details), 'secret-file');
  });

  test('a files dir that is the data dir exempts nothing', () => {
    const files = new FilesDir(data, data);
    assert.equal(refusal(files, secret), 'secret-file');
    assert.equal(refusal(files, path.join(data, 'control.token')), 'secret-file');
    assert.equal(refusal(files, path.join(data, 'orbitdb', 'keystore', 'key')), 'secret-file');
    const saved = files.saveResult(result('zdpuDelivery', 'pdf'), 'report');
    assert.equal(refusal(files, saved), 'secret-file', 'a saved file is in the data dir too');
  });

  test('a files dir that holds the data dir exempts nothing in the data dir', () => {
    const files = new FilesDir(root, data);
    assert.equal(refusal(files, secret), 'secret-file');
    assert.equal(refusal(files, path.join(data, 'control.token')), 'secret-file');
    assert.equal(refusal(files, path.join(data, 'orbitdb', 'keystore', 'key')), 'secret-file');
    const saved = files.saveResult(result('zdpuDelivery', 'pdf'), 'report');
    assert.equal(files.read(saved).bytes.toString(), 'pdf', 'a saved file outside the data dir is read');
  });

  test('on Windows, network and device paths are refused', { skip: process.platform !== 'win32' }, () => {
    const files = new FilesDir(path.join(data, 'mcp-files'), data);
    const drive = secret[0];
    const rest = secret.slice(3);
    for (const p of [
      `\\\\localhost\\${drive}$\\${rest}`,
      `\\\\127.0.0.1\\${drive}$\\${rest}`,
      `//localhost/${drive}$/${rest.replaceAll('\\', '/')}`,
      `\\\\?\\UNC\\localhost\\${drive}$\\${rest}`,
      `\\\\?\\${secret}`,
      `\\\\.\\${secret}`,
    ])
      assert.equal(refusal(files, p), 'network-path', p);
    assert.throws(
      () => files.read(`\\\\localhost\\${drive}$\\${rest}`),
      (err) =>
        errorText(err).endsWith(
          'Name the file by its path on a local drive, not through a network share or a device path.',
        ),
    );
  });
});
