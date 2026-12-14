import {expect,it} from 'vitest';
import {bookStay,rentalPlan,roadPoints,timeline,rentalWarnings} from '../apps/web/src/services/journey';
import {seedPlaces} from '../apps/web/src/services/places';
import {defaultBudget,estimateBudget} from '../apps/web/src/services/budget';
import {restoreSaved} from '../apps/web/src/stores/places-store';
import {flightPlan} from '../apps/web/src/services/flight-plan';
import {AmapClient} from '../apps/api/src/amap';
import type {PlanDay,Rental} from '../packages/shared-types/src';

const rental:Rental={from:'甲',to:'乙',pickup:'09:00',dropoff:'09:01',endDayId:'d2',rate:200,fee:50};
const days:PlanDay[]=[{id:'d1',rental},{id:'d2'}];
const [hotel,spot]=seedPlaces;
it('preserves round trips, room nights and independent accounting after restoration',()=>{
  const stops=bookStay({days,stops:[{placeId:spot.id,dayId:'d2',role:'visit',visitMinutes:23}]},hotel.id,0,2,{rooms:2,rate:120,bookingId:'two'});
  const p=restoreSaved({days,stops});
  const points=roadPoints(p,seedPlaces,'d2');
  expect(points.map(v=>v.name)).toEqual([hotel.name,spot.name,hotel.name]);
  expect(new Set(points.map(v=>v.id)).size).toBe(3);
  expect(p.stops.map(s=>s.visitMinutes)).toContain(23);
  const r=estimateBudget(p,{...defaultBudget,room:600,rental:300},new Map(),new Map());
  expect(r.totals.room).toBe(48000);expect(r.totals.rental).toBe(45000);
  const items=timeline(p,p.days[1],new Map(),null,[]);
  expect(items.find(t=>t.detail==='23 分钟')?.time).toBeNull();
});
it('rounds up partial rental days and rejects invalid rental ranges',()=>{
  expect(rentalPlan(days)?.count).toBe(2);
  expect(rentalPlan([{id:'d1',rental:{...rental,dropoff:'09:00'}},days[1]])?.count).toBe(1);
  expect(rentalPlan([days[0]])).toBeUndefined();
  expect(rentalPlan([{id:'d1',rental:{...rental,endDayId:'d1',dropoff:'08:00'}}])).toBeUndefined();
});
it('detects both insufficient time after landing and an early departure',()=>{
  const row={date:'2031-03-10',origin:'sha',destination:'ljg',number:'MU1234',depart:'06:00',arrive:'08:30',price:600,captured:1,source:'page',overnight:false,from:'浦东',to:'三义'};
  const p=restoreSaved({days,startDate:row.date,flights:[row,{...row,date:'2031-03-11',origin:'ljg',destination:'sha',number:'MU4321',depart:'10:00',arrive:'13:00'}]});
  expect(rentalWarnings(p.days,flightPlan(p,[]).legs)).toHaveLength(2);
});
it('converts the anchor, requests nearby hotels in distance order and rejects non-hotel results',async()=>{
  const calls:URL[]=[];
  const poi={id:'HTEST123',location:'100.23,26.88',typecode:'100100',name:'试验客栈'};
  const api=new AmapClient(()=>'fixture',async input=>{
    const url=new URL(String(input));calls.push(url);
    return Response.json({status:'1',locations:'100.24,26.89',pois:[poi,{...poi,typecode:'050000'}]});
  });
  expect(await api.hotels({longitude:100.22,latitude:26.87,coordinateSystem:'WGS84'})).toHaveLength(1);
  expect(calls[1].pathname).toBe('/v3/place/around');
  expect(calls[1].searchParams.get('location')).toBe('100.24,26.89');
  expect(calls[1].searchParams.get('sortrule')).toBe('distance');
});
