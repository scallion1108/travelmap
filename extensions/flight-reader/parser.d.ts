export type Flight = {
  number:string; depart:string; arrive:string; overnight:boolean;
  price:number; from:string; to:string; airline?:string;
};
export function readCalendar(text:string,departure:string):{date:string;price:number}[];
export function parseCard(text:string):Flight|null;
export function parseList(text:string):Flight[];
export function readCards(root:HTMLElement,onCard?:(element:HTMLElement,incomplete:boolean)=>void):Flight[];
