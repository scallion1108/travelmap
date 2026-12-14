import {it,expect} from 'vitest';
import {airport,clock,flightArc,resolveAirport,flightPlan,estimateDay,defaultTiming,validTiming} from '../apps/web/src/services/flight-plan';
import type {Quote} from '../apps/web/src/services/flights';
import coordinates from '../apps/web/src/services/airport-coordinates.json';
import names from '../apps/web/src/services/airports.json';
const q:Quote={origin:'sha',destination:'ljg',number:'MU1234',from:'浦东国际机场T2',to:'三义机场',date:'2030-12-31',depart:'20:30',arrive:'00:15',overnight:true,price:500,captured:1,source:'page'};
it('covers the airport directory and does not guess ambiguous airports',()=>{
  expect(Object.keys(coordinates).sort()).toEqual(Object.keys(names).sort());
  for(const [x,y] of Object.values(coordinates)){expect(x).toBeGreaterThan(73);expect(x).toBeLessThan(136);expect(y).toBeGreaterThan(17);expect(y).toBeLessThan(54);}
  expect(resolveAirport('sha','')).toBeNull();
  expect(resolveAirport('sha-airport','')?.code).toBe('sha');
  expect(resolveAirport('bjs','大兴国际机场')?.code).toBe('pkx');
  expect(resolveAirport('ctu','天府机场T1')?.code).toBe('tfu');
  expect(resolveAirport('sha',q.from)?.code).toBe('pvg');
});
it('curves outbound and return in different directions and anchors both endpoints',()=>{
  const a=airport('pvg')!.position,b=airport('ljg')!.position;
  const path=flightArc(a,b);
  expect(path[0]).toEqual(a);expect(path.at(-1)).toEqual(b);
  expect(path[32]).not.toEqual(flightArc(b,a)[32]);
});
it('links overnight arrivals to the next day without touching road stops',()=>{
  const plan={days:[{id:'d1'},{id:'d2'}],startDate:q.date,flights:[q]};
  const inputs=[{dayId:'d1',points:[airport('sha')!]},{dayId:'d2',points:[airport('dlu')!]}];
  const {legs,links}=flightPlan(plan,inputs);
  expect(legs[0].arrivalDate).toBe('2031-01-01');
  expect(links.map(x=>[x.dateId,x.kind,x.points[0].id,x.points[1].id])).toEqual([['d1','dropoff','airport-sha','airport-pvg'],['d2','pickup','airport-ljg','airport-dlu']]);
  expect(inputs[1].points.length).toBe(1);
  expect(flightPlan({...plan,startDate:''},inputs).links).toEqual([]);
  expect(flightPlan(plan,[{dayId:'d2',points:[airport('pek')!]}]).links).toEqual([]);
});
it('warns about a missed departure and never treats missing driving data as zero',()=>{
  const start={time:600,drive:30},back={time:900,drive:30};
  expect(estimateDay(defaultTiming,2,30,start,back)).toEqual({start:690,end:840,latest:750,slack:-90});
  expect(estimateDay(defaultTiming,2,null,start,back).slack).toBeNull();
  expect(estimateDay(defaultTiming,2,30,{...start,drive:null},back).slack).toBeNull();
  expect(clock(-30)).toBe('前日 23:30');expect(clock(1455)).toBe('次日 00:15');
  expect(validTiming({...defaultTiming,start:'25:00'})).toBeUndefined();
});
