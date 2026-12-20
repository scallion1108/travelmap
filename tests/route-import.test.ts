import {expect,it} from 'vitest';
import {shareFragment,readShareText} from '../apps/web/src/services/route-import';
import {MAX_SHARE_CHARS} from '../apps/web/src/services/trip-share';

it('extracts the TravelMap fragment from mixed chat messages without opening a host',()=>{
  const hash='#trip=v1.AB-cd_E01';
  expect(shareFragment('明天出发！https://example.org/tour/'+hash+'。')).toBe(hash);
  expect(shareFragment('http://127.0.0.1:5173/'+hash+'\n'+hash)).toBe(hash);
  expect(shareFragment(hash)).toBe(hash);
});

it('rejects ambiguous, missing, invalid or overlong shares',async()=>{
  expect(()=>shareFragment('https://example.com/#unrelated')).toThrow('未找到');
  expect(()=>shareFragment('#trip=v1.x #trip=v1.y')).toThrow('多条路线');
  expect(()=>shareFragment('a'.repeat(MAX_SHARE_CHARS*2+1))).toThrow('过长');
  await expect(readShareText('#trip=v1.corrupt')).rejects.toThrow('损坏');
  await expect(readShareText('#trip=v9.test')).rejects.toThrow('版本');
});
