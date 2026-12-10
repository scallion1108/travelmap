import {test as base,expect} from '@playwright/test';
// Automated UI tests never spend the user's real Amap quota. Tests needing online
// data override these routes with explicitly synthetic fixtures.
export const test=base.extend({page:async({page},use)=>{
  await page.route('**/api/places/**',async route=>{
    if(new URL(route.request().url()).pathname.endsWith('/status'))await route.fulfill({json:{configured:false,provider:'amap'}});
    else await route.fulfill({status:503,json:{error:{code:'NOT_CONFIGURED',message:'在线地点服务尚未配置，可继续使用本地景点与地图选点。'}}});
  });
  await page.route('**/api/routes/**',route=>route.fulfill({status:503,json:{error:{code:'NOT_CONFIGURED',message:'路线服务尚未配置。'}}}));
  await use(page);
}});
export {expect};
export type {Page} from '@playwright/test';
