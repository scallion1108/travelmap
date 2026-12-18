import {afterEach,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

afterEach(()=>vi.useRealTimers());

function setup(){
  vi.useFakeTimers();
  const url='https://flights.ctrip.com/online/list/oneway-sha-ljg?depdate=2026-12-17';
  const state:Record<string,unknown>={'20':{id:'test',tab:10,windowId:2,url,until:Date.now()+25000}};
  let receive:Function,focused=1;
  const planner={active:true,windowId:1};
  const update=vi.fn(async (id:number)=>{focused=id});
  const sendMessage=vi.fn(async()=>true);
  const ignore={addListener:()=>{}};
  const chrome={
    runtime:{onMessage:{addListener:(fn:Function)=>{receive=fn}}},
    storage:{session:{get:async()=>({...state}),set:async(patch:object)=>Object.assign(state,patch)}},
    windows:{get:async(id:number)=>({focused:id===focused}),update,onFocusChanged:ignore},
    tabs:{get:async()=>planner,sendMessage,onRemoved:ignore}
  };
  runInNewContext(readFileSync('extensions/flight-reader/worker.js','utf8'),{chrome,URL,setTimeout,Date,importScripts:()=>{}});
  const send=(type:string)=>new Promise(resolve=>receive({type},{tab:{id:20},frameId:0,url},resolve));
  return {send,planner,update,sendMessage,focus:(id:number)=>{focused=id}};
}

it('only wakes a stalled window once and returns to the original planner',async()=>{
  const {send,update}=setup();
  expect(await send('resume')).toBe(true);
  expect(await send('resume')).toBe(false);
  await vi.advanceTimersByTimeAsync(5600);
  expect(update.mock.calls.map(c=>c[0])).toEqual([2,1]);
});

it('does not switch focus when the owner is inactive, in another window or editing',async()=>{
  const {send,planner,focus,update,sendMessage}=setup();
  planner.active=false;
  expect(await send('resume')).toBe(false);
  planner.active=true;
  focus(3);
  expect(await send('resume')).toBe(false);
  focus(1);
  sendMessage.mockResolvedValue(false);
  expect(await send('resume')).toBe(false);
  expect(update).not.toHaveBeenCalled();
});

it('does not pull focus back after the user intervenes',async()=>{
  for(const action of ['interact','switch']){
    const {send,update,focus}=setup();
    expect(await send('resume')).toBe(true);
    if(action==='interact')await send('interact');
    else focus(3);
    await vi.advanceTimersByTimeAsync(5600);
    expect(update).toHaveBeenCalledTimes(1);
  }
});
