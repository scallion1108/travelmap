import {expect,it} from 'vitest';
import {guestBackup,selectJourney} from '../apps/web/src/account/guest-planner';
import {storageKeys} from '../apps/web/src/services/planner-db';
import {restoreSaved} from '../apps/web/src/stores/places-store';

const [working,places,,strategy,plans]=storageKeys;
it('does not import a new empty workspace',()=>{
  expect(guestBackup({})).toBeNull();
  expect(guestBackup({[working]:JSON.stringify(restoreSaved({tripId:'initial-new'}))})).toBeNull();
});
it('brings over legacy stops, strategy and favorite places without a plan library',()=>{
  const result=guestBackup({
    [working]:JSON.stringify({tripId:'legacy-trip',tripName:'冬日川西',stops:[{role:'visit',placeId:'meili'}],favorites:['meili']}),
    [strategy]:'recommended',
  })!;
  expect(result.data.activeTripId).toBe('legacy-trip');
  expect(result.data.workspace.draft.trip.stops[0].dayId).toBeTruthy();
  expect(result.data.favoritePlaces[0].destinationId).toBe('meili');
  expect(result.options).toEqual({duplicates:'keep',restoreWorkspace:true});
});
it('does not add a placeholder trip when only importing favorites',()=>{
  const result=guestBackup({[working]:JSON.stringify({favorites:['meili']})})!;
  expect(result.options.restoreWorkspace).toBe(false);
  expect(result.data.favoritePlaces).toHaveLength(1);
});
it('does not fall back to stale or malformed data for a broken workspace',()=>{
  expect(()=>guestBackup({[plans]:'{"version":2,"plans":[]}'})).toThrow();
  expect(()=>guestBackup({[working]:JSON.stringify({stops:[{placeId:'missing',role:'visit'}]})})).toThrow();
  expect(()=>guestBackup({[places]:'invalid'})).toThrow();
});
it('copies a selected plan with the original draft and no unrelated favorites',()=>{
  const {data}=guestBackup({[working]:JSON.stringify({tripName:'原稿',tripId:'first',favorites:['meili']})})!;
  const original=data.plans[0];
  data.favoriteRoutes.push({id:'draft1',tripId:'first',snapshot:original,favoriteName:'原稿',favoritedAt:data.exportedAt});
  data.plans.push({...original,sourceFavoriteId:'draft1',sourceTripId:'first',trip:{...original.trip,tripId:'second',tripName:'计划'}});
  const single=selectJourney(data,'second');
  expect(single.plans).toHaveLength(1);
  expect(single.workspace.draft.trip.tripName).toBe('计划');
  expect(single.favoriteRoutes[0].tripId).toBe('first');
  expect(single.favoriteRoutes[0].snapshot.trip.favorites).toEqual([]);
  expect(single.favoritePlaces).toEqual([]);
  expect(data.favoritePlaces).toHaveLength(1);
});
