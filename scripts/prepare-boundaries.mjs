import { readFileSync, writeFileSync } from 'node:fs';
const root = new URL('../', import.meta.url);
const raw = JSON.parse(readFileSync(new URL('data/imports/china-adm1.geojson', root), 'utf8').replace(/^\uFEFF/, ''));
const names = {
  'Yunnan Province': ['yunnan', '云南省'], 'Sichuan Province': ['sichuan', '四川省'],
  'Tibet Autonomous Region': ['tibet', '西藏自治区'], 'Qinghai Province': ['qinghai', '青海省'],
  'Guizhou Province': ['guizhou', '贵州省'], 'Chongqing Municipality': ['chongqing', '重庆市'],
};
const features = raw.features.filter(f => names[f.properties.shapeName]).map(f => {
  const [id, name] = names[f.properties.shapeName];
  return {...f, id, properties: {...f.properties, regionId: id, name}};
});
if (features.length !== 6 || new Set(features.map(f => f.id)).size !== 6) throw new Error('Expected six distinct provinces');
writeFileSync(new URL('data/geojson/southwest-admin1.json', root), JSON.stringify({type:'FeatureCollection',features}) + '\n');
console.log(`Prepared ${features.length} administrative boundaries; original geometry preserved.`);
