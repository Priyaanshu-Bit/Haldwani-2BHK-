export interface PackChunkMeta {
  file: string;
  startFrame: number;
  endFrame: number;
  frameCount: number;
  byteLength: number;
}

export interface FramePackManifest {
  version: string;
  totalFrames: number;
  mime: string;
  totalBytes: number;
  chunks: PackChunkMeta[];
}

interface DownloadPackedFramesOptions {
  packDir: string;
  cacheVersion?: string;
  expectedFrames: number;
  signal?: AbortSignal;
  onProgress?: (fraction: number) => void;
}

function withVersion(url: string, version?: string): string {
  return version ? `${url}?v=${encodeURIComponent(version)}` : url;
}

async function fetchChunkWithProgress(
  url: string,
  expectedLength: number,
  signal: AbortSignal | undefined,
  onBytesDelta: (delta: number) => void
): Promise<Uint8Array> {
  const resp = await fetch(url, { signal, credentials: 'same-origin' });
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status} loading frame pack chunk ${url}`);
  }

  if (!resp.body) {
    const ab = await resp.arrayBuffer();
    onBytesDelta(ab.byteLength || expectedLength);
    return new Uint8Array(ab);
  }

  const reader = resp.body.getReader();
  const contentLen = Number(resp.headers.get('content-length')) || expectedLength;
  const out = new Uint8Array(contentLen);
  let received = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value || value.byteLength === 0) continue;

    if (received + value.byteLength <= out.byteLength) {
      out.set(value, received);
    } else {
      // Fallback resize if server compressed or altered reported length
      const grown = new Uint8Array(received + value.byteLength);
      grown.set(out.subarray(0, received), 0);
      grown.set(value, received);
      received += value.byteLength;
      onBytesDelta(value.byteLength);
      // Continue reading into dynamically grown chunks
      const rest: Uint8Array[] = [grown];
      let totalRest = grown.byteLength;
      while (true) {
        const next = await reader.read();
        if (next.done) break;
        if (next.value && next.value.byteLength > 0) {
          rest.push(next.value);
          totalRest += next.value.byteLength;
          onBytesDelta(next.value.byteLength);
        }
      }
      const merged = new Uint8Array(totalRest);
      let pos = 0;
      for (const part of rest) {
        merged.set(part, pos);
        pos += part.byteLength;
      }
      return merged;
    }

    received += value.byteLength;
    onBytesDelta(value.byteLength);
  }

  return received === out.byteLength ? out : out.subarray(0, received);
}

/** Downloads all WebP binary pack chunks in parallel with live byte-level progress and unpacks them into zero-copy Blob views. */
export async function downloadPackedFrames({
  packDir,
  cacheVersion,
  expectedFrames,
  signal,
  onProgress,
}: DownloadPackedFramesOptions): Promise<(Blob | null)[]> {
  const manifestUrl = withVersion(`${packDir}/manifest.json`, cacheVersion);
  const manifestResp = await fetch(manifestUrl, { signal, credentials: 'same-origin' });
  if (!manifestResp.ok) {
    throw new Error(`HTTP ${manifestResp.status} loading manifest ${manifestUrl}`);
  }
  const manifest = (await manifestResp.json()) as FramePackManifest;
  const frameCount = manifest.totalFrames || expectedFrames;
  const blobs: (Blob | null)[] = new Array(frameCount).fill(null);

  const totalBytes = Math.max(
    1,
    manifest.totalBytes || manifest.chunks.reduce((sum, c) => sum + c.byteLength, 0)
  );
  let loadedBytes = 0;

  const chunkVersion = cacheVersion || manifest.version;
  const buffers = await Promise.all(
    manifest.chunks.map((chunk) =>
      fetchChunkWithProgress(
        withVersion(`${packDir}/${chunk.file}`, chunkVersion),
        chunk.byteLength,
        signal,
        (delta) => {
          loadedBytes += delta;
          onProgress?.(Math.min(1, loadedBytes / totalBytes));
        }
      )
    )
  );

  // Slice packed [uint32LE length][webp bytes] records into zero-copy WebP Blobs
  for (let c = 0; c < manifest.chunks.length; c++) {
    const chunk = manifest.chunks[c];
    const bytes = buffers[c];
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let offset = 0;
    for (let f = chunk.startFrame; f <= chunk.endFrame; f++) {
      if (offset + 4 > bytes.byteLength) {
        throw new Error(`Truncated frame header at frame ${f} in ${chunk.file}`);
      }
      const len = view.getUint32(offset, true);
      offset += 4;
      if (offset + len > bytes.byteLength) {
        throw new Error(`Truncated frame payload at frame ${f} in ${chunk.file}`);
      }
      blobs[f - 1] = new Blob([bytes.subarray(offset, offset + len) as unknown as BlobPart], {
        type: manifest.mime || 'image/webp',
      });
      offset += len;
    }
  }

  onProgress?.(1);
  return blobs;
}
