import {expect, type Page} from '@playwright/test';

// Check the actual committed data, independently of the in-memory stores.
export async function plannerData(page:Page, key?:string) {
  await expect(page.locator('[data-save-state]').first()).toHaveAttribute('data-save-state','saved');
  return page.evaluate(key => new Promise<string|null>((resolve,reject)=>{
    const req=indexedDB.open('travelmap-planning');
    req.onerror=()=>reject(req.error);
    req.onsuccess=()=>{
      const db=req.result;
      const tx=db.transaction('records');
      const read=key ? tx.objectStore('records').get(key) : tx.objectStore('records').getAll();
      tx.oncomplete=()=>{db.close();resolve(key ? read.result ?? null : JSON.stringify(read.result));};
      tx.onabort=()=>reject(tx.error);
    };
  }),key);
}

// Only used with Playwright's isolated contexts, on a blank same-origin page.
export async function freshPlanner(page:Page) {
  await page.route('**/test-reset-planner',route=>route.fulfill({contentType:'text/html',body:'<html></html>'}));
  await page.goto('/test-reset-planner');
  await page.evaluate(()=>new Promise<void>((resolve,reject)=>{
    localStorage.clear();
    const req=indexedDB.deleteDatabase('travelmap-planning');
    req.onsuccess=()=>resolve();
    req.onerror=()=>reject(req.error);
  }));
  await page.goto('/');
}
