// Render a local contact sheet for human review; never edits the source photos.
import {readFile, readdir} from 'node:fs/promises';
import {chromium} from '@playwright/test';
const read = async path => JSON.parse((await readFile(path, 'utf8')).replace(/^\uFEFF/, ''));
const places = [...await read('data/poi/places.json'), ...await read('data/imports/catalog-expansion/new-places.json')];
const files = await readdir('apps/web/public/images');
const unique = [...new Map(places.map(p => [p.id, p])).values()];
const escape = text => text.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const browser = await chromium.launch({channel: 'msedge', headless: true});
try {
  const page = await browser.newPage({viewport: {width: 1200, height: 900}});
  await page.setContent(`<style>body{font:16px sans-serif;background:#f3f5f2;margin:12px}main{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}figure{margin:0;background:white;padding:7px}img{width:100%;height:160px;object-fit:cover}figcaption{height:42px}</style><main>${unique.map(p => {
    const file = files.find(f => f.startsWith(p.id + '.'));
    return `<figure>${file ? `<img src="http://127.0.0.1:5173/images/${file}">` : '<p>NO PHOTO</p>'}<figcaption>${escape(p.name)} · ${p.id}</figcaption></figure>`;
  }).join('')}</main>`);
  await page.waitForFunction(() => [...document.images].every(img => img.complete));
  await page.screenshot({path: 'docs/catalog-photo-review.jpg', fullPage: true});
  console.log({images: await page.locator('img').count(), failed: await page.locator('img').evaluateAll(images => images.filter(i => !i.naturalWidth).map(i => i.src))});
} finally {await browser.close();}
