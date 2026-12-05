import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const source = path.join(import.meta.dirname, 'entry.png');
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const output = path.join(outputDir, 'entry.png');
const maxBytes = 1024 * 1024;
const maxDimension = 1024;

function readJpegSize(data: Buffer): { width: number; height: number } {
  if (data.length < 4 || data[0] !== 0xff || data[1] !== 0xd8) {
    throw new Error('entry.png must contain a JPEG image');
  }

  const sof = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
  let width = 0;
  let height = 0;
  let offset = 2;

  while (offset < data.length) {
    if (data[offset] !== 0xff) throw new Error('Malformed JPEG marker');
    while (offset < data.length && data[offset] === 0xff) offset++;
    if (offset >= data.length) break;

    const marker = data[offset++];
    if (marker === 0xd9) break;
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (offset + 2 > data.length) throw new Error('Truncated JPEG segment');

    const segmentLength = data.readUInt16BE(offset);
    if (segmentLength < 2 || offset + segmentLength > data.length) {
      throw new Error('Invalid JPEG segment length');
    }

    if (sof.has(marker)) {
      if (segmentLength < 7) throw new Error('Invalid JPEG frame header');
      height = data.readUInt16BE(offset + 3);
      width = data.readUInt16BE(offset + 5);
    }

    offset += segmentLength;
    if (marker === 0xda) break;
  }

  if (width < 1 || height < 1) throw new Error('JPEG dimensions were not found');
  if (data[data.length - 2] !== 0xff || data[data.length - 1] !== 0xd9) {
    throw new Error('JPEG must end with the EOI marker');
  }
  return { width, height };
}

const image = await readFile(source);
if (image.length > maxBytes) throw new Error('Image exceeds the 1 MiB limit');

const { width, height } = readJpegSize(image);
if (width > maxDimension || height > maxDimension) {
  throw new Error('Image dimensions exceed 1024 by 1024 pixels');
}

await mkdir(outputDir, { recursive: true, mode: 0o755 });
await writeFile(output, image, { mode: 0o644 });
