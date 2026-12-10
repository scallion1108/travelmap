import { createServer } from 'node:http';
import { AmapClient } from './amap.ts';
import { createApiHandler } from './handler.ts';
import { readServerEnv } from './config.ts';
const server=createServer(createApiHandler(new AmapClient(()=>readServerEnv().key)));
const {port}=readServerEnv();
if(!Number.isInteger(port)||port<1||port>65535)throw new Error('PORT 配置无效');
server.listen(port,'127.0.0.1',()=>console.log(`TravelMap API: http://127.0.0.1:${port}`));
server.on('error',()=>{console.error('API 启动失败，请检查端口是否被占用。');process.exitCode=1;});
