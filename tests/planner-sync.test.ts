import {describe,expect,it} from 'vitest';
import {syncAction} from '../apps/web/src/account/planner-sync';

describe('account planner synchronization decisions',()=>{
  const base={revision:'v1',hash:'original',updated_at:'2026-12-21T00:00:00Z'};
  it('does not seed the cloud from an empty workspace',()=>{
    expect(syncAction(undefined,'blank',true,null)).toBe('ready');
    expect(syncAction(undefined,'blank',true,'v1','stored')).toBe('pull');
    expect(syncAction(undefined,'edit',false,null)).toBe('push');
  });
  it('protects unrelated local changes at first sign-in',()=>{
    expect(syncAction(undefined,'mine',false,'v1','another')).toBe('conflict');
  });
  it('recognizes a write whose response was lost',()=>{
    expect(syncAction(base,'edited',false,'v2','edited')).toBe('same');
    expect(syncAction(undefined,'edited',false,'v1','edited')).toBe('same');
  });
  it('checks both sides and never interprets a missing remote row as a deletion',()=>{
    expect(syncAction(base,'original',false,'v1')).toBe('same');
    expect(syncAction(base,'original',false,'v2','another')).toBe('pull');
    expect(syncAction(base,'edited',false,'v2','another')).toBe('conflict');
    expect(syncAction(base,'edited',false,null)).toBe('missing');
    expect(syncAction(base,'deleted-last',true,'v1')).toBe('push');
  });
});
