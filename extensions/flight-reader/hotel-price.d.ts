export type HotelPrice={value:number;basis:'night'|'total'};
export function parseHotelPrice(raw:string):HotelPrice|undefined;
export function selectedPrice(raw:string):number|undefined;
