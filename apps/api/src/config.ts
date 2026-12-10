import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { fileURLToPath } from 'node:url';

// Read only in Node. Refresh on requests so saving .env does not need a restart.
export function readServerEnv(){
  let file:Record<string,string|undefined>={};
  try{file=parseEnv(readFileSync(fileURLToPath(new URL('../../../.env',import.meta.url)),'utf8'));}catch{/* Missing configuration is represented by status, never a fake success. */}
  return {key:process.env.AMAP_WEB_SERVICE_KEY||file.AMAP_WEB_SERVICE_KEY||'',port:Number(process.env.PORT||file.PORT||3001)};
}
