import {useFavoritesStore} from '../stores/favorites-store';
import type {Place} from '@travelmap/shared-types';
import {seedPlaces,withCatalogImage} from './places';
export function tripPlaces(s:{snapshotPlaces?:Place[];customPlaces:Place[];onlinePlaces:Place[]}){return [...new Map([...seedPlaces,...useFavoritesStore.getState().places.map(f=>f.place),...s.snapshotPlaces??[],...s.customPlaces,...s.onlinePlaces].map(p=>[p.id,p])).values()].map(withCatalogImage);}
