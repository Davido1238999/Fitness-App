// Renders the app icons with the preinstalled Chromium. Run: node scripts/icons.mjs
import { chromium } from "playwright";
const svg = (s) => `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 512 512">
<rect width="512" height="512" fill="#000"/>
<path d="M96 300 L186 300 L226 190 L286 360 L326 250 L416 250" fill="none" stroke="#c8f542" stroke-width="44" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const p = await b.newPage();
for (const s of [192, 512]) {
  await p.setViewportSize({ width: s, height: s });
  await p.setContent(`<body style="margin:0">${svg(s)}</body>`);
  await p.screenshot({ path: `public/icon-${s}.png`, clip: { x: 0, y: 0, width: s, height: s } });
}
await b.close();
