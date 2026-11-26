/**
 * WOFF 1.0 to plain SFNT (TrueType/OpenType), using the browser's DecompressionStream.
 * @pdf-lib/fontkit's own WOFF path fails in the browser bundle, so fonts are unwrapped here first.
 * Format: https://www.w3.org/TR/WOFF/ (header 44 bytes, 20-byte table entries, zlib-compressed tables).
 */
async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function woffToSfnt(woff: Uint8Array): Promise<Uint8Array> {
  const v = new DataView(woff.buffer, woff.byteOffset, woff.byteLength);
  if (v.getUint32(0) !== 0x774f4646) return woff; // not 'wOFF': already a plain font
  const flavor = v.getUint32(4);
  const numTables = v.getUint16(12);
  const tables: { tag: number; checksum: number; data: Uint8Array }[] = [];
  for (let i = 0; i < numTables; i++) {
    const e = 44 + i * 20;
    const tag = v.getUint32(e),
      offset = v.getUint32(e + 4),
      compLength = v.getUint32(e + 8),
      origLength = v.getUint32(e + 12),
      checksum = v.getUint32(e + 16);
    const raw = woff.subarray(offset, offset + compLength);
    const data = compLength < origLength ? await inflate(raw) : raw;
    tables.push({ tag, checksum, data });
  }
  // SFNT offset table + records, tables 4-byte aligned, in the original (tag-sorted) order
  let entrySelector = 0;
  while (2 ** (entrySelector + 1) <= numTables) entrySelector++;
  const searchRange = 2 ** entrySelector * 16;
  const headerLen = 12 + numTables * 16;
  const total = headerLen + tables.reduce((a, t) => a + ((t.data.length + 3) & ~3), 0);
  const out = new Uint8Array(total);
  const o = new DataView(out.buffer);
  o.setUint32(0, flavor);
  o.setUint16(4, numTables);
  o.setUint16(6, searchRange);
  o.setUint16(8, entrySelector);
  o.setUint16(10, numTables * 16 - searchRange);
  let at = headerLen;
  tables.forEach((t, i) => {
    const r = 12 + i * 16;
    o.setUint32(r, t.tag);
    o.setUint32(r + 4, t.checksum);
    o.setUint32(r + 8, at);
    o.setUint32(r + 12, t.data.length);
    out.set(t.data, at);
    at += (t.data.length + 3) & ~3;
  });
  return out;
}
