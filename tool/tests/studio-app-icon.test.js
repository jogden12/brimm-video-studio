// The app's icon: the white B with V and S on Evergreen (Jason, 15 Dec 2026), which build-app.sh puts in the app when the commit has it.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ICNS = join(dirname(fileURLToPath(import.meta.url)), "..", "studio-app", "AppIcon.icns");

// The chunks of an .icns file: a 4-byte type and a 4-byte big-endian length (its own 8 bytes included), after the file's own header.
function chunks(bytes) {
  const found = new Map();
  for (let at = 8; at + 8 <= bytes.length; ) {
    const type = bytes.toString("latin1", at, at + 4);
    const length = bytes.readUInt32BE(at + 4);
    if (length < 8) break;
    found.set(type, bytes.subarray(at + 8, at + length));
    at += length;
  }
  return found;
}

// A PNG's width and height, from its IHDR chunk.
function size(png) {
  assert.equal(png.toString("latin1", 1, 4), "PNG", "each image in the icon is a PNG");
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
}

describe("the app's icon", () => {
  it("is in tool/studio-app, where build-app.sh looks for it", () => {
    assert.ok(existsSync(ICNS), "tool/studio-app/AppIcon.icns is missing");
  });

  it("is an icns file whose length matches its header", () => {
    const bytes = readFileSync(ICNS);
    assert.equal(bytes.toString("latin1", 0, 4), "icns");
    assert.equal(bytes.readUInt32BE(4), bytes.length);
  });

  it("has every size macOS asks for, each the size its type names", () => {
    const found = chunks(readFileSync(ICNS));
    // iconutil writes 16 and 32 pixels as ic04 and ic05, packed ARGB rather than PNG, so those two are only looked for.
    for (const type of ["ic04", "ic05"]) assert.ok(found.has(type), `the icon has no ${type}`);
    // ic11 16@2x, ic12 32@2x, ic07 128, ic13 128@2x, ic08 256, ic14 256@2x, ic09 512, ic10 512@2x
    const want = { ic11: 32, ic12: 64, ic07: 128, ic13: 256, ic08: 256, ic14: 512, ic09: 512, ic10: 1024 };
    for (const [type, px] of Object.entries(want)) {
      assert.ok(found.has(type), `the icon has no ${type} (${px} pixels)`);
      assert.deepEqual(size(found.get(type)), [px, px], `${type} is not ${px} pixels`);
    }
  });

  it("is drawn on Evergreen, not navy", () => {
    // The 1024-pixel image's middle-left, inside the rounded square but left of the B, is the ground colour. Read it raw:
    // decoding the PNG needs zlib, which node has.
    const png = chunks(readFileSync(ICNS)).get("ic10");
    const pixel = groundPixel(png);
    assert.deepEqual(pixel, [0x17, 0x3b, 0x32]);
  });
});

// The colour at (200, 512) of a 1024-pixel 8-bit RGBA or RGB PNG, without filters other than those PNG defines.
import { inflateSync } from "node:zlib";
function groundPixel(png) {
  const [w] = size(png);
  const type = png[25];
  const channels = type === 6 ? 4 : type === 2 ? 3 : 0;
  assert.ok(channels, "the 1024-pixel image is 8-bit RGB or RGBA");
  let data = [];
  for (let at = 8; at < png.length; ) {
    const length = png.readUInt32BE(at);
    const kind = png.toString("latin1", at + 4, at + 8);
    if (kind === "IDAT") data.push(png.subarray(at + 8, at + 8 + length));
    at += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(data));
  const stride = w * channels;
  let prev = Buffer.alloc(stride);
  let row;
  for (let y = 0; y <= 512; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    row = Buffer.alloc(stride);
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? row[i - channels] : 0, b = prev[i], c = i >= channels ? prev[i - channels] : 0;
      let p;
      if (filter === 0) p = 0;
      else if (filter === 1) p = a;
      else if (filter === 2) p = b;
      else if (filter === 3) p = (a + b) >> 1;
      else { const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c); p = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      row[i] = (line[i] + p) & 0xff;
    }
    prev = row;
  }
  const x = 200 * channels;
  return [row[x], row[x + 1], row[x + 2]];
}
