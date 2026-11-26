/**
 * Object storage for keypoints, keyframes and opt-in video.
 * v1 ships the local-filesystem backend; an S3 backend can implement the same interface (docs/DECISIONS.md).
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync, existsSync, statSync, createReadStream, createWriteStream, openSync, readSync, closeSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export interface Storage {
  put(key: string, data: Buffer): Promise<void>;
  putStream(key: string, body: ReadableStream<Uint8Array>, maxBytes: number): Promise<number>;
  get(key: string): Promise<Buffer | null>;
  /** Whole object, or bytes start..end inclusive. `size` is always the full object size. */
  stream(key: string, range?: { start: number; end: number }): { stream: ReadableStream<Uint8Array>; size: number } | null;
  /** First bytes of an object (content sniffing). */
  head(key: string, bytes: number): Buffer | null;
  delete(key: string): Promise<void>;
  deletePrefix(prefix: string): Promise<void>;
}

const KEY_RE = /^[A-Za-z0-9_-]+(\/[A-Za-z0-9_.-]+)*$/;

export class TooLargeError extends Error {}

export class LocalStorage implements Storage {
  constructor(private root: string) {
    mkdirSync(root, { recursive: true });
  }
  private path(key: string) {
    if (!KEY_RE.test(key) || key.includes('..')) throw new Error('Invalid storage key');
    const p = resolve(this.root, key);
    if (!p.startsWith(resolve(this.root) + sep)) throw new Error('Invalid storage key');
    return p;
  }
  async put(key: string, data: Buffer) {
    const p = this.path(key);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, data);
  }
  async putStream(key: string, body: ReadableStream<Uint8Array>, maxBytes: number) {
    const p = this.path(key);
    mkdirSync(dirname(p), { recursive: true });
    let size = 0;
    const counter = new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, ctl) {
        size += chunk.byteLength;
        if (size > maxBytes) ctl.error(new TooLargeError('Too large'));
        else ctl.enqueue(chunk);
      },
    });
    try {
      await pipeline(Readable.fromWeb(body.pipeThrough(counter) as never), createWriteStream(p));
    } catch (e) {
      rmSync(p, { force: true });
      throw e;
    }
    return size;
  }
  async get(key: string) {
    const p = this.path(key);
    return existsSync(p) ? readFileSync(p) : null;
  }
  stream(key: string, range?: { start: number; end: number }) {
    const p = this.path(key);
    if (!existsSync(p)) return null;
    return { stream: Readable.toWeb(createReadStream(p, range)) as ReadableStream<Uint8Array>, size: statSync(p).size };
  }
  head(key: string, bytes: number) {
    const p = this.path(key);
    if (!existsSync(p)) return null;
    const fd = openSync(p, 'r');
    try {
      const buf = Buffer.alloc(bytes);
      const n = readSync(fd, buf, 0, bytes, 0);
      return buf.subarray(0, n);
    } finally {
      closeSync(fd);
    }
  }
  async delete(key: string) {
    rmSync(this.path(key), { force: true });
  }
  async deletePrefix(prefix: string) {
    rmSync(this.path(prefix), { recursive: true, force: true });
  }
}
