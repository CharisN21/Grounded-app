// Builds the logo and PWA / iOS icons from the brand artwork (public/brand-art.jpg).
// The mark is a square crop centred on the reclining figure and its rose-coloured roots.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const art = 'data:image/jpeg;base64,' + readFileSync(new URL('../public/brand-art.jpg', import.meta.url)).toString('base64');
const out = (n) => new URL(`../public/${n}`, import.meta.url).pathname;

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent(`<img id="a" src="${art}">`);
await page.waitForFunction(() => document.getElementById('a').complete);

// crop: x,y,size in source pixels (736x876). `pad` shrinks the art inside a forest-green field for maskable icons.
const jobs = [
  ['logo-mark.png', 256, { x: 96, y: 300, s: 560 }, 0, 'circle'],
  ['pwa-192.png', 192, { x: 96, y: 300, s: 560 }, 0, 'square'],
  ['pwa-512.png', 512, { x: 96, y: 300, s: 560 }, 0, 'square'],
  ['apple-touch-icon.png', 180, { x: 96, y: 300, s: 560 }, 0, 'square'],
  ['pwa-512-maskable.png', 512, { x: 40, y: 230, s: 680 }, 0, 'square'],
  ['favicon-64.png', 64, { x: 150, y: 380, s: 460 }, 0, 'circle'],
];
for (const [name, size, c, , shape] of jobs) {
  const data = await page.evaluate(({ size, c, shape }) => {
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const g = cv.getContext('2d');
    if (shape === 'circle') {
      g.beginPath();
      g.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
      g.clip();
    }
    g.fillStyle = '#0b1f0e';
    g.fillRect(0, 0, size, size);
    g.imageSmoothingQuality = 'high';
    g.drawImage(document.getElementById('a'), c.x, c.y, c.s, c.s, 0, 0, size, size);
    return cv.toDataURL('image/png').split(',')[1];
  }, { size, c, shape });
  writeFileSync(out(name), Buffer.from(data, 'base64'));
}
await browser.close();
console.log('brand icons written');
