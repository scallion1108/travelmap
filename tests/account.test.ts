import {describe,expect,it,vi} from 'vitest';
import {authMessage,config,readCallback} from '../apps/web/src/account/auth';

describe('email authentication boundaries',()=>{
  it('only configures the browser SDK with a publishable key and secure project origin',()=>{
    const host='https://example.supabase.co',key='sb_publishable_fixture-only';
    expect(config(host+'/',key)).toEqual({url:host,key});
    expect(config(host,'sb_secret_fixture')).toBeUndefined();
    expect(config('http://example.supabase.co',key)).toBeUndefined();
    expect(config(host+'/auth',key)).toBeUndefined();
    expect(config()).toBeUndefined();
  });
  it('leaves a shared trip untouched and removes callback credentials before routing',()=>{
    const replaceState=vi.fn();
    vi.stubGlobal('history',{replaceState});
    try{
      expect(readCallback(new URL('https://example.org/?code=unrelated#trip=v1.sample') as unknown as Location)).toBeUndefined();
      expect(replaceState).not.toHaveBeenCalled();
      expect(readCallback(new URL('https://example.org/auth/reset?code=sample&next=external') as unknown as Location)).toMatchObject({code:'sample'});
      expect(replaceState).toHaveBeenCalledWith(null,'','/');
    }finally{vi.unstubAllGlobals();}
  });
  it('does not echo provider responses that might contain user data',()=>{
    expect(authMessage({message:'sensitive value'})).not.toContain('sensitive');
    expect(authMessage({status:429})).toContain('频繁');
    expect(authMessage({code:'invalid_credentials'})).toContain('邮箱或密码');
  });
});
