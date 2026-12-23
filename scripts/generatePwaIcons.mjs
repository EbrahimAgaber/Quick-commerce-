import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const outDir = path.resolve(process.cwd(), 'public', 'icons');
fs.mkdirSync(outDir, { recursive: true });

/**
 * Generates an SVG for the Quick E-Commerce app icon.
 * @param {{ maskable?: boolean; monochrome?: boolean }} opts
 */
function buildIconSvg({ maskable = false, monochrome = false } = {}) {
  if (monochrome) {
    // 72x72 crisp white notification badge on transparent background
    return `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <g fill="none" stroke="#FFFFFF" stroke-linecap="round" stroke-linejoin="round">
    <path d="M180 184v-28c0-42 34-76 76-76s76 34 76 76v28" stroke-width="34"/>
    <path d="M126 184h260l24 218c3 28-19 54-48 54H150c-29 0-51-26-48-54l24-218z" fill="#FFFFFF" stroke-width="20"/>
    <path d="M276 236l-64 88h52l-18 76 72-96h-52l10-68z" fill="#000000" stroke="none"/>
  </g>
</svg>`.trim();
  }

  // Maskable icons require key graphics inside the inner 80% safe zone (radius 204px from 256,256)
  // Using scale 0.72 centered keeps plenty of breathing room for circle/squircle/teardrop Android masks.
  const transform = maskable ? 'translate(256 256) scale(0.72) translate(-256 -256)' : '';
  const cornerRadius = maskable ? 0 : 112;

  return `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#071A2E"/>
      <stop offset="55%" stop-color="#0B253F"/>
      <stop offset="100%" stop-color="#0F3558"/>
    </linearGradient>
    <radialGradient id="glow" cx="50%" cy="46%" r="52%">
      <stop offset="0%" stop-color="#10B981" stop-opacity="0.34"/>
      <stop offset="60%" stop-color="#38BDF8" stop-opacity="0.10"/>
      <stop offset="100%" stop-color="#0B253F" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="bagBody" x1="15%" y1="10%" x2="85%" y2="95%">
      <stop offset="0%" stop-color="#34D399"/>
      <stop offset="50%" stop-color="#10B981"/>
      <stop offset="100%" stop-color="#0284C7"/>
    </linearGradient>
    <linearGradient id="handleGrad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#A7F3D0"/>
      <stop offset="100%" stop-color="#7DD3FC"/>
    </linearGradient>
    <linearGradient id="boltGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FFFFFF"/>
      <stop offset="100%" stop-color="#E0F2FE"/>
    </linearGradient>
    <filter id="shadow" x="-15%" y="-15%" width="130%" height="130%">
      <feDropShadow dx="0" dy="14" stdDeviation="16" flood-color="#020617" flood-opacity="0.42"/>
    </filter>
  </defs>

  <!-- Background -->
  <rect width="512" height="512" rx="${cornerRadius}" fill="url(#bg)"/>
  <rect width="512" height="512" rx="${cornerRadius}" fill="url(#glow)"/>

  <!-- Subtle tech grid accent -->
  <g stroke="#38BDF8" stroke-opacity="0.07" stroke-width="2">
    <line x1="0" y1="128" x2="512" y2="128"/>
    <line x1="0" y1="256" x2="512" y2="256"/>
    <line x1="0" y1="384" x2="512" y2="384"/>
    <line x1="128" y1="0" x2="128" y2="512"/>
    <line x1="256" y1="0" x2="256" y2="512"/>
    <line x1="384" y1="0" x2="384" y2="512"/>
  </g>

  <!-- Emblem -->
  <g transform="${transform}" filter="url(#shadow)">
    <!-- Shopping Bag Handle -->
    <path
      d="M192 184v-28c0-35.3 28.7-64 64-64s64 28.7 64 64v28"
      fill="none"
      stroke="url(#handleGrad)"
      stroke-width="26"
      stroke-linecap="round"
    />

    <!-- Shopping Bag Body -->
    <path
      d="M138 184h236c13.5 0 24.8 10.2 26.2 23.6l18.5 174c2.1 19.6-13.2 36.4-32.9 36.4H126.2c-19.7 0-35-16.8-32.9-36.4l18.5-174C113.2 194.2 124.5 184 138 184z"
      fill="url(#bagBody)"
    />

    <!-- Subtle top sheen on bag -->
    <path
      d="M142 196h228c6.8 0 12.6 5.2 13.3 12l2.6 24H126.1l2.6-24c0.7-6.8 6.5-12 13.3-12z"
      fill="#FFFFFF"
      fill-opacity="0.16"
    />

    <!-- Handle rivets -->
    <circle cx="192" cy="216" r="10" fill="#0B253F" fill-opacity="0.35"/>
    <circle cx="320" cy="216" r="10" fill="#0B253F" fill-opacity="0.35"/>

    <!-- Quick Lightning Bolt -->
    <path
      d="M276 234l-64 84h49l-17 72 68-88h-49l13-68z"
      fill="url(#boltGrad)"
    />
  </g>
</svg>`.trim();
}

const targets = [
  { file: 'icon-512.png', size: 512, opts: { maskable: false } },
  { file: 'icon-192.png', size: 192, opts: { maskable: false } },
  { file: 'icon-maskable-512.png', size: 512, opts: { maskable: true } },
  { file: 'icon-maskable-192.png', size: 192, opts: { maskable: true } },
  { file: 'apple-touch-icon.png', size: 180, opts: { maskable: true } },
  { file: 'favicon-32.png', size: 32, opts: { maskable: false } },
  { file: 'badge-72.png', size: 72, opts: { monochrome: true } },
];

async function main() {
  for (const t of targets) {
    const svg = Buffer.from(buildIconSvg(t.opts));
    const dest = path.join(outDir, t.file);
    await sharp(svg, { density: 300 })
      .resize(t.size, t.size)
      .png({ compressionLevel: 9 })
      .toFile(dest);
    console.log(`Generated ${t.file} (${t.size}x${t.size})`);
  }
}

main().catch((err) => {
  console.error('Failed to generate PWA icons:', err);
  process.exit(1);
});
