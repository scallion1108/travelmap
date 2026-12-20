import {test,expect,type Page} from './fixtures';
import {plannerData} from './planner-data';

const legacy={tripId:'original',tripName:'旧版旅行',days:[{id:'day-1'}],stops:[{placeId:'meili',dayId:'day-1',role:'visit'}]};
const key='travelmap-phase2-v1';
const title=(page:Page)=>page.getByLabel('旅行名称',{exact:true});
async function open(page:Page){
  await page.goto('/');
  await page.getByRole('button',{name:/我的行程/}).click();
}
async function rename(page:Page,name:string) {
  await title(page).fill(name);
  await title(page).press('Enter');
}

test('a full legacy origin migrates without a journal, preserves source and reloads edits',async({page})=>{
  await page.addInitScript(({key,legacy})=>{
    if(localStorage.getItem(key))return;
    localStorage.setItem(key,JSON.stringify(legacy));
    for(const size of [1000000,100000,10000,1000,100,10,1]){
      try{for(let i=0;i<12;i++)localStorage.setItem('filler'+size+'-'+i,'x'.repeat(size));}catch{}
    }
  },{key,legacy});
  await open(page);
  await expect(title(page)).toHaveValue(legacy.tripName);
  expect(await page.evaluate(()=>{
    try {localStorage.setItem('probe','x'.repeat(2048));return false;}catch{return true;}
  })).toBe(true);
  await rename(page,'迁移后继续编辑');
  await page.getByRole('button',{name:'保存草稿',exact:true}).click();
  const library=JSON.parse((await plannerData(page,'travelmap-route-library-v1'))!);
  expect(library.favorites[0].snapshot.trip.tripId).toBe(legacy.tripId);
  expect(await page.evaluate(key=>localStorage.getItem(key),key)).toBe(JSON.stringify(legacy));
  await page.reload();
  await page.getByRole('button',{name:/我的行程/}).click();
  await expect(title(page)).toHaveValue('迁移后继续编辑');
  await page.getByRole('button',{name:'备份与恢复',exact:true}).click();
  await expect(page.locator('.planner-storage')).toContainText('道路缓存');
});

test('aborted transactions retain the committed revision and retry pending edits',async({page})=>{
  await page.addInitScript(({key,legacy})=>localStorage.setItem(key,JSON.stringify(legacy)),{key,legacy});
  await open(page);
  await plannerData(page);
  await page.evaluate(()=>{
    const original=IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put=function(...args:Parameters<typeof original>){
      const req=original.apply(this,args);
      if(this.name==='records' && args[1]==='revision' && !sessionStorage.allowSave)this.transaction.abort();
      return req;
    };
  });
  await rename(page,'等待重试');
  await expect(page.locator('.planner-warning')).toContainText('修改未保存');
  await expect(title(page)).toHaveValue('等待重试');
  const committed=await page.evaluate(key=>new Promise(resolve=>{
    const req=indexedDB.open('travelmap-planning');
    req.onsuccess=()=>{
      const db=req.result,read=db.transaction('records').objectStore('records').get(key);
      read.onsuccess=()=>{db.close();resolve(JSON.parse(read.result).tripName);};
    };
  }),key);
  expect(committed).toBe(legacy.tripName);
  await page.evaluate(()=>{sessionStorage.allowSave='yes';});
  await page.getByRole('button',{name:'重试保存'}).click();
  expect(JSON.parse((await plannerData(page,key))!).tripName).toBe('等待重试');
  await expect(page.locator('.planner-warning')).toHaveCount(0);
});

test('a stale tab cannot overwrite a newer revision',async({page,context})=>{
  await page.addInitScript(({key,legacy})=>localStorage.setItem(key,JSON.stringify(legacy)),{key,legacy});
  await open(page);await plannerData(page);
  const other=await context.newPage();
  await open(other);await plannerData(other);
  await rename(other,'另一页已保存');
  await plannerData(other);
  await rename(page,'旧窗口的修改');
  await expect(page.locator('.planner-warning')).toContainText('其他标签页');
  expect(JSON.parse((await plannerData(other,key))!).tripName).toBe('另一页已保存');
});

test('migration uses the original state of an interrupted legacy import',async({page})=>{
  await page.addInitScript(({key,legacy})=>{
    const before=[key,'travelmap-saved-places-v1','travelmap-route-library-v1','travelmap-route-strategy','travelmap-trips-v1']
      .map(k=>[k,k===key?JSON.stringify(legacy):null]);
    localStorage.setItem('travelmap-import-journal-v1',JSON.stringify({version:2,before}));
    localStorage.setItem(key,'partial');
  },{key,legacy});
  await open(page);
  await expect(title(page)).toHaveValue(legacy.tripName);
  expect(JSON.parse((await plannerData(page,key))!).tripId).toBe(legacy.tripId);
  expect(await page.evaluate(key=>localStorage.getItem(key),key)).toBe('partial');
});


test('a surviving plan library restores its active trip even when the legacy editor record is missing',async({page})=>{
  await page.addInitScript(legacy=>{
    const snapshot={trip:legacy,snapshotVersion:1,strategy:'recommended',cache:{}};
    localStorage.setItem('travelmap-trips-v1',JSON.stringify({version:1,plans:[snapshot],activeTripId:legacy.tripId}));
  },legacy);
  await open(page);
  await expect(title(page)).toHaveValue(legacy.tripName);
  const trips=JSON.parse((await plannerData(page,'travelmap-trips-v1'))!);
  expect(trips.plans).toHaveLength(1);
  expect(trips.plans[0].trip.stops).toEqual(legacy.stops);
});

test('when IndexedDB is unavailable the legacy workspace remains intact and can be exported',async({page})=>{
  await page.addInitScript(({key,legacy})=>{
    localStorage.setItem(key,JSON.stringify(legacy));
    Object.defineProperty(window,'indexedDB',{value:undefined});
  },{key,legacy});
  await open(page);
  await expect(title(page)).toHaveValue(legacy.tripName);
  await expect(page.locator('.planner-warning')).toContainText('无法读写');
  await page.locator('.planner-warning button').click();
  const download=page.waitForEvent('download');
  await page.getByRole('button',{name:'下载完整备份'}).click();
  const file=await download;
  const backup=JSON.parse(await (await import('node:fs/promises')).readFile((await file.path())!,'utf8'));
  expect(backup.workspace.draft.trip.tripId).toBe(legacy.tripId);
  expect(await page.evaluate(key=>localStorage.getItem(key),key)).toBe(JSON.stringify(legacy));
});

test('a road over the old 4M limit is shared by a draft, survives reload and is collected after its last use',async({page})=>{
  test.setTimeout(90000);
  const trip={...legacy,stops:[...legacy.stops,{placeId:'lijiang',dayId:'day-1',role:'visit'}]};
  await page.addInitScript(({key,trip})=>localStorage.setItem(key,JSON.stringify(trip)),{key,trip});
  let requests=0;
  await page.route('**/api/routes/driving',async r=>{
    requests++;
    const {points,dayId,strategy}=r.request().postDataJSON();
    const [a,b]=points, updatedAt=new Date().toISOString();
    const geometry=Array.from({length:125000},(_,i)=>[99+i/128901,28-i/129077]);
    expect(JSON.stringify(geometry).length).toBeGreaterThan(4000000);
    await r.fulfill({json:{id:'long',dayId,strategy,provider:'amap',coordinateSystem:'WGS84',updatedAt,complete:true,
      totalDistanceMeters:1000,totalDurationSeconds:100,
      segments:[{id:'leg',originId:a.id,destinationId:b.id,originName:a.name,destinationName:b.name,status:'ready',
        distanceMeters:1000,durationSeconds:100,geometry,roads:[],warnings:[],updatedAt}]}});
  });
  const roads=()=>page.evaluate(()=>new Promise<number>((resolve,reject)=>{
    const req=indexedDB.open('travelmap-planning');
    req.onsuccess=()=>{
      const db=req.result,read=db.transaction('roads').objectStore('roads').count();
      read.onsuccess=()=>{db.close();resolve(read.result);};
      read.onerror=()=>reject(read.error);
    };
  }));
  await open(page);
  const map=page.getByTestId('map-canvas');
  await expect(map).toHaveAttribute('data-route-segment-count','1',{timeout:20000});
  await page.getByRole('button',{name:'保存草稿',exact:true}).click();
  const draft=JSON.parse((await plannerData(page,'travelmap-route-library-v1'))!);
  const plans=JSON.parse((await plannerData(page,'travelmap-trips-v1'))!);
  expect(draft.favorites[0].snapshot.cache['day-1']).toBe(plans.plans[0].cache['day-1']);
  expect(await roads()).toBe(1);
  await page.reload();
  await page.getByRole('button',{name:/我的行程/}).click();
  await expect(map).toHaveAttribute('data-route-segment-count','1',{timeout:20000});
  expect(requests).toBe(1);
  await page.locator('.itinerary-list li').last().getByRole('button',{name:/移除|删除/}).first().click();
  await plannerData(page);
  expect(await roads()).toBe(1);
  await page.getByRole('button',{name:'保存修改',exact:true}).click();
  await expect.poll(roads).toBe(0);
});
