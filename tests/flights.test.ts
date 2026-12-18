import {expect,it} from 'vitest';
import {parseCard,parseList,readCalendar} from '../extensions/flight-reader/parser.js';
import {ctripUrl,findAirports,matchesAirport,returnLeg,emptyFilters,matchesFilters} from '../apps/web/src/services/flights';
import airports from '../apps/web/src/services/airports.json';
it('finds mainland airports, distinguishes airport filtering from city queries',()=>{
  expect(Object.keys(airports)).toHaveLength(269);
  expect(findAirports('浦东国际机场')[0].code).toBe('pvg');
  expect(findAirports('LJG')[0].name).toContain('丽江');
  expect(findAirports('北京').map(a=>a.code)).toEqual(expect.arrayContaining(['bjs','pek','pkx']));
  expect(ctripUrl({origin:'pvg',destination:'tfu',date:'2030-02-01'})).toContain('sha-ctu');
  expect(matchesAirport('pvg','虹桥机场')).toBe(false);
  expect(matchesAirport('pvg','浦东国际机场T2')).toBe(true);
});
it('resolves calendar dates over new year and ignores duplicate carousel copies and unrelated fares',()=>{
  const block='12-30周三\n¥500\n12-31周四 ¥910\n01-01元旦\n¥1,260低\n01-02 周六 ¥460\n';
  expect(readCalendar(block+block+'02-01周一 ¥600\n¥390起','2026-12-30')).toEqual([
    {date:'2026-12-30',price:500},{date:'2026-12-31',price:910},{date:'2027-01-01',price:1260},{date:'2027-01-02',price:460}
  ]);
});
it('round and open-jaw legs return to the outbound origin',()=>{
  const out={origin:'sha',destination:'ljg',date:'2026-12-30'},back={origin:'kmg',destination:'sha',date:'2027-01-05'};
  expect(returnLeg('round',out,back)).toEqual({...back,origin:'ljg'});
  expect(returnLeg('open',out,back)).toEqual(back);
});
it('applies airline, local time slots and inclusive price range to an overnight flight',()=>{
  const row={...parseCard(late)!,origin:'sha',destination:'ljg',date:'2026-12-30',captured:0,source:'page' as const};
  expect(matchesFilters(row,{airline:'9C',depart:'3',arrive:'0',min:'580',max:'580'})).toBe(true);
  expect(matchesFilters(row,{...emptyFilters,arrive:'3'})).toBe(false);
  expect(matchesFilters(row,{...emptyFilters,airline:'MU'})).toBe(false);
});
const early='MU1234\n07:30\n虹桥机场T2\n10:50\n三义机场\n¥ 1,200';
const late='9C5678 23:55 02:30 +1天 ￥580';
it('normalizes compact times and split numbers from rendered cards',()=>{
  expect(parseCard('MU\u00a01234 7：15 10:05 ¥620起')).toMatchObject({number:'MU1234',depart:'07:15',price:620});
  expect(parseCard('9C\u200b5678 23:55 2:30 +1 ￥580')).toMatchObject({number:'9C5678',arrive:'02:30',overnight:true});
  expect(parseCard('9C5678 23:55 2:30 +10 ￥580')).toBeNull();
  expect(parseCard('MU1234 27:15 10:05 ¥620起')).toBeNull();
});
it('separates the airport transfer banner from the actual direct fare',()=>{
  const card='春秋航空\n9C6617 空客320(中)\n15:20\n浦东国际机场 T2\n19:30\n三义机场\n接送机最高60元满减券\n¥\n610起\n经济舱2.1折\n订票';
  expect(parseCard(card)).toMatchObject({number:'9C6617',price:610,depart:'15:20',arrive:'19:30',from:'浦东国际机场T2'});
  expect(parseCard(card.replace('接送机最高60元满减券','优惠券'))).toBeNull();
  expect(parseCard(card.replace('19:30','中转15小时20分 19:30'))).toBeNull();
  expect(parseCard(card.replace('610起','60优惠券'))).toBeNull();
});
it('keeps direct and codeshare fares while separating discounts in the Shanghai–Lijiang layout',()=>{
  const cases=[
    ['9C6733','赠接送机85折优惠券',460],
    ['CA8559','已减¥30\n景点玩乐95折立减券',570],
    ['MU6145','景点玩乐95折立减券',620],
    ['HO1227','宠物进客舱\n景点玩乐95折立减券',695],
    ['CZ099','共享',1360]
  ] as const;
  for(const [number,label,price] of cases){
    const card=number+' 空客320(中)\n07:55\n浦东国际机场 T2\n11:50\n三义机场\n'+label+'\n¥\n'+price+'起\n经济舱';
    expect(parseCard(card)).toMatchObject({number,price});
  }
  expect(parseCard('CA8559 07:55 11:50 已减¥30')).toBeNull();
  expect(parseCard('CA8559 07:55 11:50 赠接送机85折优惠券 ¥30')).toBeNull();
  expect(parseCard('CA8559 07:55 11:50 已减¥30 ¥570起 ¥690起')).toBeNull();
});
it('extracts direct flights and overnight arrivals',()=>{
  expect(parseList(early+'\n春秋航空 '+late)).toEqual([
    {number:'MU1234',depart:'07:30',arrive:'10:50',overnight:false,from:'虹桥机场T2',to:'三义机场',price:1200},
    {number:'9C5678',depart:'23:55',arrive:'02:30',overnight:true,from:'',to:'',price:580}
  ]);
});
it('skips ambiguous prices, transfers and incomplete records',()=>{
  for(const s of [early+' 中转',early+' ¥50',early.replace('¥','立减 ¥'),early+late,late.replace('+1天',''),'请登录','CA1234 09:30 ¥120']){
    expect(parseCard(s)).toBeNull();
  }
  expect(parseList('CA1234 23:55 01:30\n'+late)).toHaveLength(1);
});
it('links only a route and date',()=>{
  expect(ctripUrl({origin:'sha',destination:'ljg',date:'2027-03-10'})).toEqual('https://flights.ctrip.com/online/list/oneway-sha-ljg?depdate=2027-03-10');
});
