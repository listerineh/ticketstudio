/**
 * Writes the brand files in static/ from the mark's one geometry (src/lib/brand/geometry.ts):
 * favicon.svg, then the PNG icons and the default share image, rendered in Chromium.
 *
 *   npm run brand:icons
 *
 * Re-run it after any change to the mark; geometry.spec.ts fails while favicon.svg is stale.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { INK, markSvg } from '../src/lib/brand/geometry.ts';

const out = (name: string) => new URL(`../static/${name}`, import.meta.url);
const font = (path: string) =>
	`data:font/woff2;base64,${readFileSync(new URL(`../node_modules/${path}`, import.meta.url)).toString('base64')}`;

writeFileSync(out('favicon.svg'), markSvg() + '\n');
console.log('static/favicon.svg');

const mark = `data:image/svg+xml;base64,${Buffer.from(markSvg()).toString('base64')}`;
const base = `
	@font-face { font-family: Anton; src: url(${font('@fontsource/anton/files/anton-latin-400-normal.woff2')}); }
	@font-face { font-family: Geist; font-weight: 100 900; src: url(${font('@fontsource-variable/geist/files/geist-latin-wght-normal.woff2')}); }
	* { margin: 0; box-sizing: border-box; }
	body { background: ${INK.black}; overflow: hidden; }`;

/** A square icon: the mark centred on poster black, at `fill` of the edge. */
const icon = (fill: number) => `<style>${base}
	body { display: grid; place-items: center; width: 100vw; height: 100vh; }
	img { width: ${fill * 100}vw; height: ${fill * 100}vw; }</style><img src="${mark}" alt="">`;

/** The default share image: the ticket itself, blown up to 1200 × 630. */
const og = `<style>${base}
	.ticket { position: absolute; inset: 40px; display: grid; grid-template-rows: 1fr 1.15fr 1fr; overflow: hidden; }
	.band { display: flex; align-items: center; padding-left: 64px; color: ${INK.black}; }
	.pink { background: ${INK.pink}; font: 400 60px/1 Anton; letter-spacing: .02em; }
	.yellow { background: ${INK.yellow}; font: 400 136px/1 Anton; letter-spacing: .01em; }
	.green { background: ${INK.green}; font: 650 38px/1 Geist; }
	.notch { position: absolute; top: 50%; width: 140px; height: 140px; margin-top: -70px; border-radius: 50%; background: ${INK.black}; }
	.perf { position: absolute; top: 0; bottom: 0; left: 78%; border-left: 12px dashed ${INK.black}; }
	</style>
	<div class="ticket">
		<div class="band pink">ENTRADAS · TICKETS</div>
		<div class="band yellow">TICKETSTUDIO</div>
		<div class="band green">Powered by ticketmesh</div>
		<div class="perf"></div>
	</div>
	<div class="notch" style="left:-30px"></div><div class="notch" style="right:-30px"></div>`;

const shots: [string, number, number, string][] = [
	['apple-touch-icon.png', 180, 180, icon(0.76)],
	['icon-192.png', 192, 192, icon(0.8)],
	['icon-512.png', 512, 512, icon(0.8)],
	// Maskable: launchers crop to a circle of 80 %, so the mark stays inside it.
	['icon-maskable-512.png', 512, 512, icon(0.56)],
	['og-default.png', 1200, 630, og]
];

const browser = await chromium.launch();
for (const [name, width, height, html] of shots) {
	const page = await browser.newPage({ viewport: { width, height } });
	await page.setContent(`<!doctype html>${html}`);
	await page.evaluate(() => document.fonts.ready);
	await page.screenshot({ path: out(name).pathname });
	await page.close();
	console.log(`static/${name}`);
}
await browser.close();
