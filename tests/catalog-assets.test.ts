import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {it,expect} from 'vitest';
import places from '../data/poi/places.json';
import images from '../data/poi/images.json';

it('ships a real local photo and complete attribution for every catalog destination',()=>{
  const assets=images as Record<string,typeof images.lijiang>;
  for(const place of places){
    const photo=assets[place.id];expect(photo,place.name).toBeDefined();
    expect(photo.url).toMatch(/^\/images\/[a-z-]+\.jpg$/);
    expect(photo.author.length).toBeGreaterThan(0);expect(photo.author).not.toMatch(/<[^>]*>/);
    expect(photo.license).toMatch(/^CC BY(?:-SA)? [\d.]+(?: de)?$|^Public domain$/);
    expect(photo.sourceUrl).toMatch(/^https:\/\/commons.wikimedia.org\/wiki\/File:/);
    expect(photo.licenseUrl).toMatch(/^https?:\/\//);
    const bytes=readFileSync(`apps/web/public${photo.url}`);
    expect(bytes.subarray(0,3).toString('hex')).toBe('ffd8ff');
    if(photo.sha256)expect(createHash('sha256').update(bytes).digest('hex')).toBe(photo.sha256);
    const entity=JSON.parse(readFileSync(`data/imports/${place.sourceId}.json`,'utf8')).entities[place.sourceId];
    expect(entity.lastrevid).toBe(place.sourceRevision);
    expect(entity.claims.P625.some((claim:any)=>{
      const c=claim.mainsnak.datavalue?.value;
      return claim.rank!=='deprecated'&&c?.globe==='http://www.wikidata.org/entity/Q2'&&Math.abs(c.longitude-place.coordinate.longitude)<1e-9&&Math.abs(c.latitude-place.coordinate.latitude)<1e-9;
    })).toBe(true);
  }
});
