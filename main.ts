import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_OUTPUT_PATH = "/output/entry.png";
const MAX_BYTES = 1_048_576;
const MAX_DIMENSION = 1024;
const EXPECTED_SHA256 =
  "157ff8e8aac3ea86c9b0cc4db497d228c54ee15a3f1bf17be6003fe9b91254ab";

const here = dirname(fileURLToPath(import.meta.url));
const assetPath = join(here, "assets", "entry.jpg");

interface ImageDims {
  width: number;
  height: number;
}

function readJpegDimensions(buf: Buffer): ImageDims {
  if (
    buf.byteLength < 4 ||
    buf[0] !== 0xff ||
    buf[1] !== 0xd8 ||
    buf[buf.byteLength - 2] !== 0xff ||
    buf[buf.byteLength - 1] !== 0xd9
  ) {
    throw new Error("Asset is not a complete JPEG (missing SOI/EOI markers)");
  }

  let offset = 2;
  while (offset + 4 < buf.byteLength) {
    if (buf[offset] !== 0xff) {
      throw new Error(`Unexpected JPEG marker byte at offset ${offset}`);
    }
    while (offset < buf.byteLength && buf[offset] === 0xff) {
      offset += 1;
    }
    const marker = buf[offset];
    offset += 1;

    if (marker === 0xd9 || marker === 0xda) {
      break;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      continue;
    }

    const segmentLength = buf.readUInt16BE(offset);
    if (segmentLength < 2 || offset + segmentLength > buf.byteLength) {
      throw new Error(`Invalid JPEG segment length at offset ${offset}`);
    }

    const isSof =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);
    if (isSof) {
      const height = buf.readUInt16BE(offset + 3);
      const width = buf.readUInt16BE(offset + 5);
      return { width, height };
    }

    offset += segmentLength;
  }

  throw new Error("JPEG SOF dimension marker not found");
}

function main(): void {
  const outputPath = process.argv[2] ?? DEFAULT_OUTPUT_PATH;
  const payload = readFileSync(assetPath);

  if (payload.byteLength === 0 || payload.byteLength > MAX_BYTES) {
    throw new Error(`Invalid image size: ${payload.byteLength} bytes`);
  }

  const { width, height } = readJpegDimensions(payload);
  if (width <= 0 || height <= 0 || width > MAX_DIMENSION || height > MAX_DIMENSION) {
    throw new Error(`Image dimensions out of bounds: ${width}x${height}`);
  }

  const digest = createHash("sha256").update(payload).digest("hex");
  if (digest !== EXPECTED_SHA256) {
    throw new Error(`SHA-256 mismatch: expected ${EXPECTED_SHA256}, got ${digest}`);
  }

  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, payload, { mode: 0o644 });

  console.log(
    `wrote ${outputPath} (${width}x${height}, ${payload.byteLength} bytes, sha256=${digest})`,
  );
}

main();
