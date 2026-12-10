import {createServer} from 'node:http';
import {access} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {AmapClient} from './amap.ts';
import {readServerEnv} from './config.ts';
import {createWebHandler} from './web-handler.ts';

const root=fileURLToPath(new URL('../../web/dist/',import.meta.url));
try{await access(new URL('../../web/dist/index.html',import.meta.url));}
catch{console.error('Website build missing. Run npm run build before npm start.');process.exit(1);}
const {port}=readServerEnv(),host=process.env.HOST||'0.0.0.0';
if(!Number.isInteger(port)||port<1||port>65535)throw new Error('PORT 配置无效');
const server=createServer(createWebHandler(new AmapClient(()=>readServerEnv().key),root));
server.requestTimeout=65000;
server.headersTimeout=15000;
server.listen(port,host,()=>console.log(`TravelMap listening on port ${port}`));
server.on('error',()=>{console.error('TravelMap failed to start; check the listening port.');process.exitCode=1;});
const shutdown=()=>{server.close(()=>process.exit(0));setTimeout(()=>process.exit(1),10000).unref();};
process.on('SIGTERM',shutdown);process.on('SIGINT',shutdown);
