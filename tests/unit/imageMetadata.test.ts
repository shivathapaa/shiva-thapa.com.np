import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The privacy scan skips binary files, so this holds the committed images to the rule that they
 * carry no metadata: no EXIF (camera, place, time), no XMP, no PNG text chunks. The built
 * AVIF and WebP files are re-encoded without any, but the sources live in the repository.
 */

const root = path.resolve(import.meta.dirname, '../..');
const IMAGES = /\.(?:png|webp|jpe?g|avif)$/i;

function imagesUnder(directory: string): string[] {
  return readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && IMAGES.test(entry.name))
    .map((entry) => path.join(entry.parentPath, entry.name));
}

/** The metadata chunks or segments a file carries, by their names. */
export function metadataIn(bytes: Buffer): string[] {
  const found: string[] = [];
  if (bytes.subarray(0, 4).toString('latin1') === 'RIFF') {
    // WebP: RIFF chunks after the 12-byte header, each padded to an even size.
    for (let offset = 12; offset + 8 <= bytes.length;) {
      const name = bytes.subarray(offset, offset + 4).toString('latin1');
      const size = bytes.readUInt32LE(offset + 4);
      if (name === 'EXIF' || name === 'XMP ') found.push(name.trim());
      offset += 8 + size + (size % 2);
    }
  } else if (bytes.readUInt32BE(0) === 0x89504e47) {
    // PNG: length, type, data, CRC.
    for (let offset = 8; offset + 8 <= bytes.length;) {
      const size = bytes.readUInt32BE(offset);
      const name = bytes.subarray(offset + 4, offset + 8).toString('latin1');
      if (['tEXt', 'iTXt', 'zTXt', 'eXIf'].includes(name)) found.push(name);
      offset += 12 + size;
    }
  } else if (bytes.readUInt16BE(0) === 0xffd8) {
    // JPEG: APP1 holds EXIF and XMP.
    for (let offset = 2; offset + 4 <= bytes.length && bytes[offset] === 0xff;) {
      const marker = bytes[offset + 1] ?? 0;
      if (marker === 0xda) break; // the image data starts
      if (marker === 0xe1) found.push('APP1');
      offset += 2 + bytes.readUInt16BE(offset + 2);
    }
  }
  return found;
}

describe('committed images', () => {
  const images = imagesUnder(path.join(root, 'src/assets'));

  it('include the product screens', () => {
    expect(images.length).toBeGreaterThan(0);
  });

  it.each(images.map((file) => [path.relative(root, file)]))('%s carries no metadata', (file) => {
    expect(metadataIn(readFileSync(path.join(root, file)))).toEqual([]);
  });

  it('finds EXIF, XMP and PNG text when they are there', () => {
    const webp = Buffer.concat([
      Buffer.from('RIFF'),
      Buffer.alloc(4),
      Buffer.from('WEBP'),
      Buffer.from('EXIF'),
      Buffer.from([2, 0, 0, 0]),
      Buffer.from([0, 0]),
    ]);
    expect(metadataIn(webp)).toEqual(['EXIF']);
    const png = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.from([0, 0, 0, 1]),
      Buffer.from('tEXt'),
      Buffer.from([0]),
      Buffer.alloc(4),
    ]);
    expect(metadataIn(png)).toEqual(['tEXt']);
  });
});
