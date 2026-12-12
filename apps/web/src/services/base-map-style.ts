import type {StyleSpecification} from 'maplibre-gl';
export function baseMapStyle():StyleSpecification {
    const customAttribution = import.meta.env.VITE_MAP_ATTRIBUTION as string | undefined;
    // Attribution environment value is plain text, never arbitrary HTML.
    const escaped = customAttribution?.replace(/[<>&"']/g, c => ({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[c]!));
    const style: StyleSpecification = {
      version: 8, sources: { basemap: { type: 'raster', tiles: [import.meta.env.VITE_MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 19,
        attribution: `${escaped && escaped !== '© OpenStreetMap contributors' ? escaped + ' · ' : ''}<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>` } },
      layers: [{id:'background', type:'background', paint:{'background-color':'#eaf0e9'}}, {id:'basemap', type:'raster', source:'basemap', paint:{'raster-saturation':-0.65, 'raster-contrast':-0.08}}],
    };
return style;
}
