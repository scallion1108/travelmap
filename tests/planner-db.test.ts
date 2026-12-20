import {expect,it} from 'vitest';
import {packPlanner,unpackPlanner,storageKeys} from '../apps/web/src/services/planner-db';

const route = (x:number)=>({inputKey:'same endpoints',route:{segments:[{geometry:[[1,2],[x,4]]}]}});
const snapshot = (x:number)=>({trip:{tripId:'t1'},cache:{day1:route(x)}});
const values = {
  [storageKeys[4]]:JSON.stringify({plans:[snapshot(3)]}),
  [storageKeys[2]]:JSON.stringify({favorites:[{snapshot:snapshot(3)}],bookmarks:[{snapshot:snapshot(5)}],backup:snapshot(3)}),
  [storageKeys[0]]:JSON.stringify({tripName:'云南',cache:'leave this alone'}),
};
it('shares identical roads across working copies, drafts and the return trip while preserving different versions',()=>{
  const packed=packPlanner(values,new Map());
  expect(packed.roads.size).toBe(2);
  expect(packed.records[storageKeys[4]]).not.toContain('geometry');
  expect(unpackPlanner(packed)).toEqual(values);
  const next=packPlanner({...values,[storageKeys[2]]:JSON.stringify({favorites:[]})},packed.roads);
  expect(next.roads.size).toBe(1);
  expect([...next.roads.values()][0]).toBe([...packed.roads.values()][0]);
  expect(unpackPlanner(next)[storageKeys[4]]).toBe(values[storageKeys[4]]);
});
it('never silently replaces an incomplete database with blank routes',()=>{
  const packed=packPlanner(values,new Map());
  packed.roads.clear();
  expect(()=>unpackPlanner(packed)).toThrow('不完整');
});
