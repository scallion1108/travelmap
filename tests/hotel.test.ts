import {it,expect} from 'vitest';
import {parseHotelPrice,selectedPrice} from '../extensions/flight-reader/hotel-price.js';
import {hotelQuery,hotelUrl} from '../apps/web/src/services/hotels';
import {bookStay} from '../apps/web/src/services/journey';
import {seedPlaces} from '../apps/web/src/services/places';
import {defaultBudget,estimateBudget} from '../apps/web/src/services/budget';
import {restoreSaved} from '../apps/web/src/stores/places-store';

it('accepts explicit nightly and full rates, never guesses from an unrelated payment',()=>{
  expect(parseHotelPrice('每间每晚 ￥380.50 起')).toEqual({value:380.5,basis:'night'});
  expect(parseHotelPrice('总价：¥1,200.01')).toEqual({value:1200.01,basis:'total'});
  expect(parseHotelPrice('¥599/间晚')).toEqual({value:599,basis:'night'});
  expect(selectedPrice('￥ 531 起')).toBe(531);
  for(const text of ['¥50','每晚 ¥0','押金 每晚¥100','总价 ¥150 ¥200','优惠券每晚¥190','早餐费¥50/晚','已订完 每晚¥800','每晚¥2,53','每晚¥66.055']){
    expect(parseHotelPrice(text)).toBeUndefined();
  }
});
it('links the destination, hotel name, rooms and stay dates without sending precise coordinates',()=>{
  const q=hotelQuery({...seedPlaces[0],name:'古城客栈 & 花园',address:'云南省丽江市古城区'},'2031-03-01','2031-03-03',2);
  expect(Object.fromEntries(new URL(hotelUrl(q)).searchParams)).toMatchObject({cityId:'37',searchWord:q.name,checkin:q.checkin,checkout:q.checkout,crn:'2',old:'1',listFilters:'29~1*29*1~1*2'});
});
it('prefers the city or county over road names and the broader prefecture',()=>{
  const query=(address:string)=>hotelQuery({...seedPlaces[0],address},'2031-03-01','2031-03-02',1);
  expect(query('云南省大理白族自治州大理市古城').city).toBe(36);
  expect(query('云南省迪庆藏族自治州香格里拉市').city).toBe(660);
  expect(query('四川省成都市武侯区西昌路').city).toBe(28);
  expect(query('江苏省南京市鼓楼区北京西路').cityName).toBe('南京');
});
it('spreads whole-stay totals across nights exactly once after saving and editing',()=>{
  const days=[{id:'d1'},{id:'d2'},{id:'d3'}],id=seedPlaces[0].id;
  const stops=bookStay({days,stops:[]},id,0,3,{rooms:2,rate:1000.01/6,totalCents:100001,bookingId:'a'});
  const p=restoreSaved({days,stops});
  const budget=estimateBudget(p,{...defaultBudget,room:400},new Map(),new Map());
  expect(p.stops.map(s=>s.stay?.nightCents)).toEqual([33334,33334,33333]);
  expect(budget.totals.room).toBe(100001);
  const edited=bookStay(p,id,0,2,{rooms:2,rate:100,bookingId:'a'});
  expect(estimateBudget({...p,stops:edited},defaultBudget,new Map(),new Map()).totals.room).toBe(40000);
});
