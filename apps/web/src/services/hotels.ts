import type {Place} from '@travelmap/shared-types';

// Destination identifiers from Ctrip's public city hotel directory.
// Prefer counties to their wider prefectures. Keep road names out of city detection.
const cities:Record<string,number>={
  香格里拉:660,德钦:3928,稻城:1222,理塘:20972,康定:4130,甘孜县:21672,泸定:7549,巴塘:21557,道孚:21366,
  小金:21609,白玉:21805,新龙:21348,阿坝县:21958,松潘:1372,九寨沟:91,都江堰:94,峨眉山:95,腾冲:1819,
  西昌:494,亚东:21050,芒康:21835,波密:21979,景洪:309,丽江:37,大理市:36,昆明:34,迪庆:93,西双版纳:35,
  成都:28,雅安:3277,攀枝花:1097,乐山:345,拉萨:41,林芝:108,日喀则:92,昌都:575,山南:439,
  西宁:124,贵阳:38,张家界:27,西安:10,重庆:4,上海:2,北京:1,广州:32,杭州:17
};
export function hotelQuery(hotel:Place,checkin:string,checkout:string,rooms:number){
  const area=hotel.address.replace(/^中国/,'').replace(/^(?:[^省]{2,5}省|[^区]{2,9}自治区)/,'');
  const named=area.match(/^([^市省区县路]{2,7})市/)?.[1];
  const cityName=Object.keys(cities).find(name=>/[市县]$/.test(name)?area.includes(name):area.includes(name+'县')||area.includes(name+'市'))
    ??named??Object.keys(cities).find(name=>area.startsWith(name))??'';
  return {name:hotel.name,cityName,city:cities[cityName]??0,checkin,checkout,rooms};
}
export function hotelUrl(q:ReturnType<typeof hotelQuery>){
  const url=new URL('/hotels/list','https://hotels.ctrip.com');
  url.search=new URLSearchParams({...(q.city?{cityId:String(q.city)}:{}),cityName:q.cityName,destName:q.cityName,
    searchWord:q.name,checkin:q.checkin,checkout:q.checkout,crn:String(q.rooms),curr:'CNY',locale:'zh-CN',
    directSearch:'1',flexType:'1',fixedDate:'0',searchType:'',listFilters:'29~1*29*1~1*2',old:'1'}).toString();
  return url.href;
}
