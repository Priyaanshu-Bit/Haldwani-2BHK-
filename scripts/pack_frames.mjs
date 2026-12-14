import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

const CHUNK_COUNT = 4;
const PACK_VERSION = '24fps-v3';

const PACK_TARGETS = [
  {
    srcDir: 'public/frames_sitara',
    outDir: 'public/frames_sitara_pack',
    mime: 'image/webp',
    ext: '.webp',
  },
  {
    srcDir: 'public/frames_sitara_mobile',
    outDir: 'public/frames_sitara_mobile_pack',
    mime: 'image/webp',
    ext: '.webp',
  },
];

async function packDirectory({ srcDir, outDir, mime, ext }) {
  const absSrc = path.resolve(srcDir);
  const absOut = path.resolve(outDir);

  const files = (await readdir(absSrc))
    .filter((f) => f.toLowerCase().endsWith(ext))
    .sort();

  if (files.length === 0) {
    throw new Error(`No ${ext} frames found in ${absSrc}`);
  }

  await rm(absOut, { recursive: true, force: true });
  await mkdir(absOut, { recursive: true });

  const totalFrames = files.length;
  const perChunk = Math.ceil(totalFrames / CHUNK_COUNT);
  const chunks = [];
  let totalBytes = 0;

  for (let c = 0; c < CHUNK_COUNT; c++) {
    const startIdx = c * perChunk;
    if (startIdx >= totalFrames) break;
    const endIdx = Math.min(totalFrames, startIdx + perChunk);
    const slice = files.slice(startIdx, endIdx);

    const frameBuffers = await Promise.all(
      slice.map((fname) => readFile(path.join(absSrc, fname)))
    );

    const chunkByteLen = frameBuffers.reduce((acc, buf) => acc + 4 + buf.length, 0);
    const chunkBuf = Buffer.allocUnsafe(chunkByteLen);
    let offset = 0;
    for (const buf of frameBuffers) {
      chunkBuf.writeUInt32LE(buf.length, offset);
      offset += 4;
      buf.copy(chunkBuf, offset);
      offset += buf.length;
    }

    const fileName = `pack_${c}.bin`;
    await writeFile(path.join(absOut, fileName), chunkBuf);

    chunks.push({
      file: fileName,
      startFrame: startIdx + 1,
      endFrame: endIdx,
      frameCount: slice.length,
      byteLength: chunkByteLen,
    });
    totalBytes += chunkByteLen;
  }

  const manifest = {
    version: PACK_VERSION,
    totalFrames,
    mime,
    totalBytes,
    chunks,
  };
  await writeFile(path.join(absOut, 'manifest.json'), JSON.stringify(manifest, null, 2));

  console.log(
    `Packed ${srcDir} -> ${outDir}: ${totalFrames} frames across ${chunks.length} chunks (${(
      totalBytes /
      (1024 * 1024)
    ).toFixed(2)} MB)`
  );
}

for (const target of PACK_TARGETS) {
  await packDirectory(target);
}
