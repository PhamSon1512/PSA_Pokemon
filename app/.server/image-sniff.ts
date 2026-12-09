/**
 * Detects the real image type from the file's first bytes. The browser-supplied `File.type`
 * is just a header the client chose, so uploads are checked against the actual content.
 */
const EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/avif': 'avif',
};

export function sniffImageType(bytes: Uint8Array): string | null {
  const b = bytes;
  const ascii = (from: number, len: number) => String.fromCharCode(...b.subarray(from, from + len));
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 8 && b[0] === 0x89 && ascii(1, 3) === 'PNG' && b[4] === 0x0d && b[5] === 0x0a) return 'image/png';
  if (b.length >= 6 && (ascii(0, 6) === 'GIF87a' || ascii(0, 6) === 'GIF89a')) return 'image/gif';
  if (b.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') return 'image/webp';
  if (b.length >= 12 && ascii(4, 4) === 'ftyp' && ['avif', 'avis'].includes(ascii(8, 4))) return 'image/avif';
  return null;
}

/** Returns the verified MIME type and a safe extension, or null if the content isn't an allowed image. */
export function verifyImage(bytes: ArrayBuffer, allowed: ReadonlySet<string> | readonly string[]) {
  const type = sniffImageType(new Uint8Array(bytes, 0, Math.min(bytes.byteLength, 32)));
  const ok = type && (Array.isArray(allowed) ? allowed.includes(type) : (allowed as ReadonlySet<string>).has(type));
  return ok ? { type: type!, ext: EXT[type!] } : null;
}
