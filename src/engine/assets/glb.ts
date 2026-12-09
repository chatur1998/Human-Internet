/**
 * Small, engine-free helpers for fetching GLB files. Kept separate from the
 * Babylon code so they can be unit-tested.
 */

/** A binary glTF file starts with the ASCII magic "glTF". */
export function isGlb(bytes: Uint8Array): boolean {
  return bytes.length >= 12 && bytes[0] === 0x67 && bytes[1] === 0x6c && bytes[2] === 0x54 && bytes[3] === 0x46;
}

/**
 * Download a file with byte-level progress. Returns null when the file is not
 * there. Dev servers answer unknown paths with index.html (200), so a missing
 * model is detected by content, not by status code.
 */
export async function fetchGlb(
  url: string,
  onProgress?: (loaded: number, total: number) => void,
  signal?: AbortSignal,
): Promise<Uint8Array | null> {
  let response: Response;
  try {
    response = await fetch(url, { signal });
  } catch (err) {
    if (signal?.aborted) throw err;
    return null;
  }
  if (!response.ok) return null;
  const type = response.headers.get('content-type') ?? '';
  if (type.includes('text/html')) return null;

  const total = Number(response.headers.get('content-length')) || 0;
  if (!response.body) {
    const bytes = new Uint8Array(await response.arrayBuffer());
    onProgress?.(bytes.length, bytes.length);
    return isGlb(bytes) ? bytes : null;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.length;
    onProgress?.(loaded, Math.max(total, loaded));
  }
  const bytes = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return isGlb(bytes) ? bytes : null;
}

/** Combine per-file progress into one 0..1 value, weighting unknown sizes equally. */
export function combinedProgress(files: readonly { loaded: number; total: number; done: boolean }[]): number {
  if (files.length === 0) return 1;
  let sum = 0;
  for (const f of files) {
    if (f.done) sum += 1;
    else if (f.total > 0) sum += Math.min(f.loaded / f.total, 0.99);
  }
  return sum / files.length;
}
