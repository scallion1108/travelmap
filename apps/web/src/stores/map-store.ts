import { create } from 'zustand';
import type { Camera, MapTheme } from '@travelmap/shared-types';
import { regionCamera } from '@travelmap/geo-utils';
interface MapState {
  panelOpen: boolean; theme: MapTheme; region: string; regionRevision: number; camera: Camera;
  status: 'loading' | 'ready' | 'error'; error: string | null;
  togglePanel(): void; setTheme(theme: MapTheme): void; selectRegion(id: string): void;
  setCamera(camera: Camera): void; setStatus(status: MapState['status'], error?: string): void;
}
export const useMapStore = create<MapState>((set) => ({
  panelOpen: true, theme: 'light', region: 'southwest', regionRevision: 0, camera: regionCamera('southwest'), status: 'loading', error: null,
  togglePanel: () => set(s => ({panelOpen: !s.panelOpen})),
  setTheme: theme => set({theme}), selectRegion: region => set(s => ({region, regionRevision: s.regionRevision + 1})),
  setCamera: camera => set({camera}), setStatus: (status, error) => set({status, error: error ?? null}),
}));
