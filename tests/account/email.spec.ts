import {test,expect,type Page} from '../e2e/fixtures';
const email='demo@example.test',password='test-secret-123';
const button=(page:Page,name:string)=>page.getByRole('button',{name,exact:true});
async function setup(page:Page){
  let name='旅行者',avatar='山';
  const requests:{url:URL; body:any}[]=[];
  await page.route('https://travelmap-auth.test/**',async route=>{
    const request=route.request();
    const url=new URL(request.url()),body=JSON.parse(request.postData()??'{}');
    const headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET, POST, PUT, DELETE, OPTIONS','access-control-allow-headers':'*'};
    if(request.method()==='OPTIONS')return route.fulfill({status:204,headers});
    if(url.pathname.startsWith('/rest/v1/'))return route.fulfill({headers,json:[]});
    requests.push({url,body});
    const address=body.email??email;
    const user={id:address===email?'b456318f-881e-4532-9ee1-98834a9b0297':'c456318f-881e-4532-9ee1-98834a9b0298',email:address,role:'authenticated',aud:'authenticated',
      user_metadata:{nickname:name,avatar},app_metadata:{provider:'email'},created_at:'2026-01-01T00:00:00Z'};
    const path=url.pathname.split('/').pop();
    if(path==='token'){
      if(body.password==='wrongpass')return route.fulfill({status:400,headers,json:{error_code:'invalid_credentials',msg:'Invalid login credentials'}});
      return route.fulfill({headers,json:{access_token:'synthetic-access',refresh_token:'synthetic-refresh',expires_in:3600,token_type:'bearer',user}});
    }
    if(path==='signup')return route.fulfill({headers,json:user});
    if(path==='user'){
      if(body.data){name=body.data.nickname;avatar=body.data.avatar;user.user_metadata=body.data;}
      return route.fulfill({headers,json:user});
    }
    if(path==='logout')return route.fulfill({status:204,headers});
    return route.fulfill({headers,json:{}});
  });
  await page.addInitScript(()=>{
    if(!localStorage.getItem('travelmap-phase2-v1'))localStorage.setItem('travelmap-phase2-v1',JSON.stringify({tripId:'guest-plan',tripName:'游客的行程',stops:[{placeId:'meili',role:'visit'}]}));
  });
  await page.goto('/');
  await button(page,'登录或注册').click();
  return requests;
}

test('beta notice offers guest mode without an authentication request',async({page})=>{
  const requests=await setup(page);
  await expect(page.getByRole('dialog')).toContainText('账号内测中');
  await button(page,'继续以游客身份使用').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(requests).toHaveLength(0);
});

test('sign-in errors, local profile, refresh, workspace isolation and logout',async({page})=>{
  const log=await setup(page);
  const dialog=page.getByRole('dialog',{name:'登录 TravelMap'});
  await dialog.screenshot({path:test.info().outputPath('login.png')});
  await dialog.getByLabel('邮箱').fill(email);
  await dialog.getByPlaceholder('输入密码').fill('wrongpass');
  await button(page,'登录').click();
  await expect(dialog.getByRole('alert')).toContainText('不正确');
  await dialog.getByPlaceholder('输入密码').fill(password);
  await button(page,'登录').click();
  await expect(button(page,'我的账号')).toBeVisible({timeout:13000});
  await expect(page.getByText('游客的行程',{exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:/我的行程/}).click();
  await expect(page.getByLabel('旅行名称',{exact:true})).not.toHaveValue('游客的行程');
  await page.getByLabel('旅行名称',{exact:true}).fill('账号路线');
  await page.getByLabel('旅行名称',{exact:true}).press('Enter');
  await button(page,'我的账号').click();
  await page.getByLabel('昵称').fill('山间旅人');
  await button(page,'海头像').click();
  await button(page,'保存资料').click();
  await expect(page.getByRole('dialog')).toContainText('资料已保存');
  await page.reload();
  await expect(button(page,'我的账号')).toHaveAttribute('title','山间旅人');
  await expect(page.getByRole('button',{name:/我的行程/})).toContainText('账号路线');
  await page.getByRole('link',{name:'旅行记忆'}).click();
  await button(page,'我的账号').click();
  await page.getByRole('dialog').screenshot({path:test.info().outputPath('profile.png')});
  await expect(button(page,'海头像')).toHaveAttribute('aria-pressed','true');
  await button(page,'退出登录').click();
  await expect(button(page,'登录或注册')).toBeVisible({timeout:12000});
  await page.getByRole('link',{name:'旅行规划'}).click();
  await expect(page.getByRole('button',{name:/我的行程/})).toContainText('游客的行程');
  expect(log.some(x=>x.url.searchParams.get('scope')==='local')).toBe(true);
  await button(page,'登录或注册').click();
  await dialog.getByLabel('邮箱').fill('second@example.test');
  await dialog.getByPlaceholder('输入密码').fill(password);
  await button(page,'登录').click();
  await expect(button(page,'我的账号')).toBeVisible();
  await expect(page.getByRole('button',{name:/我的行程/})).toContainText('点击开启新旅程');
  await page.getByRole('link',{name:'旅行记忆'}).click();
  await expect.poll(async()=>page.evaluate(async()=> (await indexedDB.databases()).filter(i=>i.name?.startsWith('travelmap-memories-v1:')).length)).toBe(2);
  expect(JSON.stringify(log)).not.toContain('游客的行程');
  expect(JSON.stringify(log)).not.toContain('账号路线');
  expect(await page.evaluate(()=>JSON.stringify({...localStorage}))).not.toContain(password);
});

test('guest import previews, copies once and preserves both workspaces',async({page})=>{
  test.setTimeout(90000);
  await setup(page);
  const click=(name:string)=>button(page,name).click({timeout:8000});
  await click('关闭账号窗口');
  await page.locator('.poi-list .poi-row').filter({hasText:'梅里雪山'}).first().click();
  await click('收藏景点');
  await page.keyboard.press('Escape');
  await page.getByRole('button',{name:/我的行程/}).click();
  await click('保存草稿');await click('草稿');await click('加入旅行计划');
  await click('登录或注册');
  await page.getByLabel('邮箱',{exact:true}).fill(email);
  await page.getByPlaceholder('输入密码').fill(password);
  await click('登录');
  await expect(button(page,'我的账号')).toBeVisible({timeout:13000});
  await expect(page.locator('[data-sync]')).toHaveAttribute('data-sync','ready');
  await click('我的账号');await click('暂停同步');
  await expect(button(page,'恢复同步')).toBeVisible();
  await click('导入游客数据');
  await expect(page.getByRole('dialog')).toContainText('新增 2 份行程与计划 · 1 份草稿');
  await expect(page.getByRole('dialog')).toContainText('新增 1 个地点收藏');
  await page.getByLabel('导入范围').selectOption('guest-plan');
  await expect(page.getByRole('dialog')).toContainText('新增 1 份行程与计划 · 1 份草稿');
  await expect(page.getByRole('dialog')).not.toContainText('新增 1 个地点收藏');
  await click('返回账号');await click('关闭账号窗口');
  await expect(page.getByRole('button',{name:/我的行程/})).toContainText('点击开启新旅程');
  await page.getByRole('button',{name:/我的行程/}).click();
  const title=page.getByLabel('旅行名称',{exact:true});
  await title.fill('账号原有行程');await title.press('Enter');
  await click('我的账号');await click('导入游客数据');
  await click('一键导入');
  await expect(page.getByRole('dialog')).toContainText('游客原件仍保留');
  await click('完成');
  await expect(title).toHaveValue('游客的行程');
  await expect(page.locator('select[aria-label="当前旅行计划"] option')).toHaveCount(3);
  await title.fill('账号中已修改');await title.press('Enter');
  await expect(page.locator('[data-save-state]')).toHaveAttribute('data-save-state','saved');
  await page.reload();
  await click('我的账号');await click('导入游客数据');
  await expect(page.getByRole('dialog')).toContainText('无需重复导入');
  await click('返回账号');await click('关闭账号窗口');
  await expect(page.getByRole('button',{name:/我的行程/})).toContainText('账号中已修改');
  await click('收藏');await expect(page.locator('.saved-place-card')).toHaveCount(1);
  await click('草稿');await expect(page.locator('[data-draft-id]')).toHaveCount(1);
  await click('计划');await expect(button(page,'导入旅行记忆')).toBeVisible();
  await click('我的账号');await click('退出登录');
  await expect(button(page,'登录或注册')).toBeVisible({timeout:13000});
  await expect(page.getByRole('button',{name:/我的行程/})).toContainText('游客的行程');
  await page.getByRole('button',{name:/我的行程/}).click();
  await expect(page.locator('select[aria-label="当前旅行计划"] option')).toHaveCount(2);
});

test('two devices sync trips, favorites, drafts and plans without overwriting a conflict',async({page,browser})=>{
  test.setTimeout(110000);
  let row:{revision:string;updated_at:string;payload:string}|undefined;
  let writes=0;
  async function connect(device:Page){
    await setup(device);
    await device.route('https://travelmap-auth.test/rest/v1/planner_workspaces**',async route=>{
      const req=route.request(), url=new URL(req.url()), method=req.method();
      const headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET, POST, PATCH, OPTIONS','access-control-allow-headers':'*'};
      if(method==='OPTIONS')return route.fulfill({status:204,headers});
      const owner='b456318f-881e-4532-9ee1-98834a9b0297';
      if(method!=='POST')expect(url.searchParams.get('user_id')).toBe('eq.'+owner);
      if(method!=='GET'){
        const body=req.postDataJSON();
        if(method==='POST'){expect(row).toBeUndefined();expect(body.user_id).toBe(owner);}
        else {expect(method).toBe('PATCH');expect(url.searchParams.get('revision')).toBe('eq.'+row!.revision);}
        expect(body.payload).not.toContain('游客的行程');
        expect(body.payload).not.toContain('synthetic-access');
        row={revision:'rev-'+(++writes),updated_at:new Date().toISOString(),payload:body.payload};
      }
      const full=url.searchParams.get('select')?.includes('payload');
      return route.fulfill({headers,json:row?[full?row:{...row,payload:undefined}]:[]});
    });
    await device.getByLabel('邮箱',{exact:true}).fill(email);
    await device.getByPlaceholder('输入密码').fill(password);
    await button(device,'登录').click();
    await expect(button(device,'我的账号')).toBeVisible({timeout:14000});
  }
  async function rename(device:Page,name:string){
    await device.getByRole('button',{name:/我的行程/}).click();
    const input=device.getByLabel('旅行名称',{exact:true});
    await input.fill(name);await input.press('Enter');
  }
  const synced=async(device:Page)=>expect(device.locator('[data-sync]')).toHaveAttribute('data-sync','synced',{timeout:12000});
  await connect(page);
  await expect(page.locator('[data-sync]')).toHaveAttribute('data-sync','ready');
  expect(writes).toBe(0);
  await page.locator('.poi-list .poi-row').filter({hasText:'梅里雪山'}).first().click();
  await button(page,'收藏景点').click();
  await page.keyboard.press('Escape');
  await button(page,'第 1 天添加梅里雪山').click();
  await rename(page,'云南行程');
  await button(page,'保存草稿').click();
  await button(page,'草稿').click();
  await button(page,'加入旅行计划').click();
  await expect.poll(()=>row&&JSON.parse(row.payload).plans.length,{timeout:12000}).toBe(2);
  await synced(page);
  expect(JSON.parse(row!.payload).favoriteRoutes).toHaveLength(1);
  expect(JSON.parse(row!.payload).favoritePlaces).toHaveLength(1);
  const initialWrites=writes;
  const other=await browser.newPage({baseURL:'http://127.0.0.1:5189',viewport:{width:1440,height:1000}});
  try{
    await other.route('**/api/**',route=>route.fulfill({status:503,json:{}}));
    await connect(other);await synced(other);
    await expect(other.getByRole('button',{name:/我的行程/})).toContainText('云南行程');
    await button(other,'收藏').click();await expect(other.locator('.saved-place-card')).toContainText('梅里雪山');
    await button(other,'草稿').click();await expect(other.locator('[data-draft-id]')).toHaveCount(1);
    await button(other,'计划').click();await expect(button(other,'导入旅行记忆')).toBeVisible();
    await button(other,'我的账号').click();await button(other,'暂停同步').click();
    await expect(button(other,'恢复同步')).toBeVisible();
    await button(other,'关闭账号窗口').click();
    await rename(other,'设备乙');
    expect(writes).toBe(initialWrites);
    await rename(page,'设备甲');
    await expect.poll(()=>JSON.parse(row!.payload).workspace.draft.trip.tripName,{timeout:12000}).toBe('设备甲');
    await button(other,'我的账号').click();await button(other,'恢复同步').click();
    await expect(other.getByText('同步冲突',{exact:true}).first()).toBeVisible();
    await button(other,'使用云端').click();await button(other,'确认使用云端').click();
    await synced(other);
    await expect(button(other,'下载上次被替换的版本')).toBeVisible();
    await button(other,'关闭账号窗口').click();
    await expect(other.getByRole('button',{name:/我的行程/})).toContainText('设备甲');
    await other.reload();await synced(other);
    expect(writes).toBe(initialWrites+1);
    await other.context().setOffline(true);
    await button(other,'收藏').click();
    await other.locator('.saved-place-card').getByRole('button',{name:'取消收藏'}).click();
    await expect(other.locator('[data-sync]')).toHaveAttribute('data-sync','offline');
    expect(JSON.parse(row!.payload).favoritePlaces).toHaveLength(1);
    await other.context().setOffline(false);
    await expect.poll(()=>JSON.parse(row!.payload).favoritePlaces.length,{timeout:12000}).toBe(0);
    await page.reload();await synced(page);
    await button(page,'收藏').click();
    await expect(page.locator('.saved-place-card')).toHaveCount(0);
    expect(writes).toBe(initialWrites+2);
  }finally{await other.close();}
});

test('signup validates confirmation and exchanges an email link only once',async({page})=>{
  const log=await setup(page);
  await button(page,'没有账号？注册').click();
  await page.getByLabel('邮箱',{exact:true}).fill(email);
  await page.getByPlaceholder('至少 8 个字符').fill(password);
  await page.getByPlaceholder('再次输入密码').fill('mismatch');
  await button(page,'注册').click();
  await expect(page.getByRole('dialog')).toContainText('两次密码不一致');
  expect(log).toHaveLength(0);
  await page.getByPlaceholder('再次输入密码').fill(password);
  await button(page,'注册').click();
  await expect(page.getByRole('dialog')).toContainText('请验证邮箱');
  const signup=log.find(x=>x.url.pathname.endsWith('/signup'))!;
  expect(signup.body.code_challenge).toBeTruthy();
  const target=new URL(signup.url.searchParams.get('redirect_to')!);
  expect(target.pathname).toBe('/auth/confirm');
  target.searchParams.set('code','synthetic-signup');
  await page.goto(target.href);
  await expect(page.getByRole('dialog')).toContainText('邮箱已验证');
  expect(page.url()).not.toContain('code=');
  await page.reload();
  await expect(button(page,'我的账号')).toBeVisible();
  expect(log.filter(x=>x.body.auth_code)).toHaveLength(1);
});

test('password recovery only after a valid callback with a local verifier',async({page})=>{
  const log=await setup(page);
  await button(page,'忘记密码？').click();
  await page.getByLabel('邮箱',{exact:true}).fill(email);
  await button(page,'发送重置邮件').click();
  await expect(page.getByRole('dialog')).toContainText('查看重置邮件');
  const sent=log.find(x=>x.url.pathname.endsWith('/recover'))!;
  const target=new URL(sent.url.searchParams.get('redirect_to')!);
  expect(target.pathname).toBe('/auth/reset');
  target.searchParams.set('code','synthetic-recovery');
  await page.goto(target.href);
  await expect(page.getByRole('dialog')).toContainText('设置新密码');
  await page.getByPlaceholder('至少 8 个字符').fill(password);
  await page.getByPlaceholder('再次输入密码').fill(password);
  await button(page,'更新密码').click();
  await expect(page.getByRole('dialog')).toContainText('密码已更新');
  expect(log.some(x=>x.url.pathname.endsWith('/user')&&x.body.password===password)).toBe(true);
  await page.goto(target.href);
  await expect(page.getByRole('dialog')).toContainText('链接已失效');
});

test('the shared header and login fit a small screen',async({page})=>{
  await page.setViewportSize({width:375,height:720});await setup(page);
  await expect(button(page,'登录')).toBeInViewport();
  await page.keyboard.press('Escape');
  await page.getByRole('link',{name:'旅行记忆'}).click();
  await expect(button(page,'登录或注册')).toBeInViewport();
  await page.locator('.topbar').screenshot({path:test.info().outputPath('mobile.png')});
  expect(await page.locator('.topbar').evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
});
