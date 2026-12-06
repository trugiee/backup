#!/usr/bin/env node
/**
 * Builds the Android launcher icons from the circle emblem (frontend/public/logo.svg).
 *
 *   node scripts/generate-app-icons.mjs [--preview <file.png>]
 *
 * Writes, for every density in mobile/android/app/src/main/res/mipmap-*:
 *   ic_launcher_foreground.png  adaptive icon layer (black emblem, transparent)
 *   ic_launcher_background.png  adaptive icon layer (solid white)
 *   ic_launcher.png             legacy square icon (Android 7 and older)
 *   ic_launcher_round.png       legacy round icon
 * and mobile/assets/icon.png (1024px master).
 *
 * The adaptive XML insets both layers by 16.7%, so each layer's PNG is shown at exactly
 * the size of the launcher's mask; the emblem is sized to sit inside it with a margin.
 * Run it again after changing the logo. It needs `sharp`, which mobile/ already depends on.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sharp = createRequire(path.join(root, 'mobile', 'package.json'))('sharp');

const LOGO_SVG = path.join(root, 'frontend', 'public', 'logo.svg');
const RES = path.join(root, 'mobile', 'android', 'app', 'src', 'main', 'res');
const MASTER = path.join(root, 'mobile', 'assets', 'icon.png');

// Emblem height as a share of the icon edge. The circle itself is about 95% of the height.
const ADAPTIVE_FILL = 0.76; // inside the launcher mask, whatever shape the phone applies
const SQUARE_FILL = 0.72; // legacy square icon
const ROUND_FILL = 0.66; // legacy round icon

const DENSITIES = {
  ldpi: { adaptive: 81, legacy: 36 },
  mdpi: { adaptive: 108, legacy: 48 },
  hdpi: { adaptive: 162, legacy: 72 },
  xhdpi: { adaptive: 216, legacy: 96 },
  xxhdpi: { adaptive: 324, legacy: 144 },
  xxxhdpi: { adaptive: 432, legacy: 192 },
};

const WHITE = { r: 255, g: 255, b: 255, alpha: 1 };
const CLEAR = { r: 0, g: 0, b: 0, alpha: 0 };

/** The emblem rendered large and cropped tight to its artwork, reused for every size. */
async function loadEmblem() {
  const big = await sharp(fs.readFileSync(LOGO_SVG), { density: 600 }).png().toBuffer();
  const { data, info } = await sharp(big).trim().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

/** `edge`x`edge` canvas with the emblem centred, `fill` of the edge tall. */
async function compose(emblem, edge, fill, background) {
  const h = Math.round(edge * fill);
  const w = Math.round((h * emblem.width) / emblem.height);
  const logo = await sharp(emblem.data).resize(w, h, { kernel: 'lanczos3' }).toBuffer();
  return sharp({ create: { width: edge, height: edge, channels: 4, background } })
    .composite([{ input: logo, left: Math.round((edge - w) / 2), top: Math.round((edge - h) / 2) }])
    .png();
}

/** Applies a white rounded-square or circle shape around a finished icon. */
async function shaped(icon, edge, shape) {
  const r = shape === 'round' ? edge / 2 : edge * 0.18;
  const mask = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${edge}" height="${edge}"><rect width="${edge}" height="${edge}" rx="${r}" ry="${r}" fill="#fff"/></svg>`
  );
  return sharp(await icon.toBuffer()).composite([{ input: mask, blend: 'dest-in' }]).png();
}

async function main() {
  const emblem = await loadEmblem();
  const writes = [];

  for (const [name, size] of Object.entries(DENSITIES)) {
    const dir = path.join(RES, `mipmap-${name}`);
    if (!fs.existsSync(dir)) continue;

    writes.push(
      (await compose(emblem, size.adaptive, ADAPTIVE_FILL, CLEAR)).toFile(path.join(dir, 'ic_launcher_foreground.png')),
      sharp({ create: { width: size.adaptive, height: size.adaptive, channels: 4, background: WHITE } })
        .png()
        .toFile(path.join(dir, 'ic_launcher_background.png')),
      (await shaped(await compose(emblem, size.legacy, SQUARE_FILL, WHITE), size.legacy, 'square')).toFile(
        path.join(dir, 'ic_launcher.png')
      ),
      (await shaped(await compose(emblem, size.legacy, ROUND_FILL, WHITE), size.legacy, 'round')).toFile(
        path.join(dir, 'ic_launcher_round.png')
      )
    );
  }

  writes.push((await compose(emblem, 1024, SQUARE_FILL, WHITE)).toFile(MASTER));
  await Promise.all(writes);
  console.log(`Wrote ${writes.length} icon files from ${path.relative(root, LOGO_SVG)}`);

  // Optional contact sheet: the adaptive icon under a circle, a squircle and a rounded square mask.
  const flag = process.argv.indexOf('--preview');
  if (flag > -1 && process.argv[flag + 1]) {
    const edge = 192;
    const layer = await compose(emblem, edge, ADAPTIVE_FILL, CLEAR);
    const logoLayer = await layer.toBuffer();
    const cells = [];
    for (const [i, rx] of [96, 60, 30].entries()) {
      const mask = Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${edge}" height="${edge}"><rect width="${edge}" height="${edge}" rx="${rx}" fill="#fff"/></svg>`
      );
      const masked = await sharp({ create: { width: edge, height: edge, channels: 4, background: WHITE } })
        .composite([{ input: logoLayer }, { input: mask, blend: 'dest-in' }])
        .png()
        .toBuffer();
      cells.push({ input: masked, left: 24 + i * (edge + 24), top: 24 });
    }
    // small sizes: how it reads at 48 and 96 px
    const tiny = await (await shaped(await compose(emblem, 96, ROUND_FILL, WHITE), 96, 'round')).toBuffer();
    const tiny48 = await sharp(tiny).resize(48, 48).toBuffer();
    cells.push({ input: tiny, left: 24, top: edge + 48 }, { input: tiny48, left: 24 + 120, top: edge + 72 });
    await sharp({
      create: { width: 24 + 3 * (edge + 24), height: edge + 48 + 120, channels: 4, background: { r: 110, g: 118, b: 130, alpha: 1 } },
    })
      .composite(cells)
      .png()
      .toFile(path.resolve(process.argv[flag + 1]));
    console.log('Preview written to', process.argv[flag + 1]);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
