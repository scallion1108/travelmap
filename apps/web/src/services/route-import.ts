import {MAX_SHARE_CHARS,readShareLink} from './trip-share';

// A copied chat message can include another host, punctuation or extra text.
// Never navigate to the supplied URL. Only the validated fragment is used.
export function shareFragment(text:string){
  if(text.length>MAX_SHARE_CHARS*2)throw new Error('文字过长，请单独粘贴分享链接。');
  const matches=text.match(/#trip=v\d+\.[A-Za-z0-9_-]+/g);
  if(!matches)throw new Error('未找到行程，请粘贴完整的 TravelMap 分享链接。');
  if(new Set(matches).size>1)throw new Error('检测到多条路线，请一次粘贴一条。');
  return matches[0];
}

export function readShareText(text:string){
  return readShareLink(shareFragment(text));
}

export async function readShareImage(file:File,signal:AbortSignal){
  if(!/^image\/(png|jpeg|webp)$/i.test(file.type))throw new Error('请选择 PNG、JPEG 或 WebP 二维码图片。');
  if(file.size>12*1024*1024)throw new Error('图片超过 12 MB，请裁剪至二维码区域。');
  signal.throwIfAborted();
  const worker=new Worker(new URL('./qr-reader.worker.ts',import.meta.url),{type:'module'});
  let timer:number|undefined;
  try{
    const text=await new Promise<string>((resolve,reject)=>{
      signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
      const fail=()=>reject(new Error('未识别到二维码，请裁剪并保留完整的白边后重试。'));
      timer=window.setTimeout(fail,12000);
      worker.onerror=fail;
      worker.onmessage=({data})=>typeof data==='string'&&data?resolve(data):fail();
      worker.postMessage(file);
    });
    return readShareText(text);
  }finally{
    window.clearTimeout(timer);
    worker.terminate();
  }
}
