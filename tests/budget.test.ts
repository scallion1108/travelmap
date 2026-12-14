import {it,expect} from 'vitest';
import {defaultBudget,estimateBudget,normalizeBudget,type BudgetRoads} from '../apps/web/src/services/budget';
import {restoreSaved} from '../apps/web/src/stores/places-store';
import {seedPlaces} from '../apps/web/src/services/places';
import type {RouteSegment} from '../packages/shared-types/src';
const [a,b]=seedPlaces;
const plan=restoreSaved({days:[{id:'a'},{id:'b'}],startDate:'2030-01-01',
  stops:[{dayId:'a',placeId:a.id,role:'visit'},{dayId:'a',placeId:b.id,role:'lodging'},{dayId:'b',placeId:a.id,role:'visit'}]});
const segment=(distanceMeters:number,tollYuan?:number)=>({status:'ready',distanceMeters,tollYuan} as RouteSegment);
const roads:BudgetRoads=new Map([['a',[{complete:true,segments:[segment(100000,23.5)]},{complete:true,segments:[segment(25000,1)]}]]]);
it('charges repeat visits, meals and individual extras per person, sharing vehicle and room costs only once',()=>{
  const budget={...defaultBudget,people:3,room:252.25,meals:60,rental:160,rentalDays:1,fuelPrice:7.5,tickets:{[a.id]:32,[b.id]:500},
    extras:[{id:'e',dayId:'b',name:'活动',price:8.9,perPerson:true}],limit:1000};
  const r=estimateBudget(plan,budget,roads,new Map());
  expect(r.totals).toEqual({flight:0,rental:16000,fuel:7500,toll:2450,room:25225,ticket:19200,meals:36000,extra:2670});
  expect(r.personal).toBe(19290);expect(r.shared).toBe(51175);
  expect(r.total).toBe(109045);expect(r.average).toBe(36348);expect(r.remaining).toBe(-9045);
  expect(r.days.reduce((n,d)=>n+d.total,0)).toBe(r.total);
});
it('counts only known legs and allows a zero override for old cached roads',()=>{
  const partial:BudgetRoads=new Map([['a',[null,{complete:false,segments:[segment(1200),segment(2000,8)]}]]]);
  const r=estimateBudget(plan,defaultBudget,partial,new Map());
  expect(r.missingRoad).toBe(true);expect(r.missingToll).toBe(true);expect(r.totals.toll).toBe(800);
  const edited=estimateBudget(plan,{...defaultBudget,tolls:{a:0}},partial,new Map());
  expect(edited.totals.toll).toBe(0);expect(edited.missingToll).toBe(false);expect(edited.meters).toBe(3200);
});
it('includes flights outside the trip exactly once without inventing a travel day',()=>{
  const flights=['2029-12-31','2030-01-02'].map(date=>({date,price:420,number:'MU1234'} as typeof plan.flights[number]));
  const r=estimateBudget({...plan,flights},{...defaultBudget,people:2},new Map(),new Map());
  expect(r.unmatched.total).toBe(84000);expect(r.days.map(d=>d.total)).toEqual([0,84000]);
  expect(r.total).toBe(168000);
});
it('sanitizes old, invalid and removed budget entries',()=>{
  const extra={id:'event',dayId:'b',name:'活动',price:23,perPerson:true};
  const raw={people:0,limit:-1,nights:90,tickets:{unknown:4,[a.id]:12.5},tolls:{a:0,b:5},extras:[extra,extra,null]};
  expect(normalizeBudget(undefined,plan.days,plan.stops)).toBeNull();
  const budget=normalizeBudget(raw,plan.days,plan.stops)!;
  expect(budget).toMatchObject({people:1,limit:0,nights:2,tickets:{[a.id]:12.5},extras:[extra]});
  const restored=normalizeBudget(budget,[plan.days[0]],plan.stops)!;
  expect(restored.tolls).toEqual({a:0});expect(restored.extras).toEqual([]);
});
