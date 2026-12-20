import jsQR from 'jsqr';

// Decode only when the user supplies an image. Keep the map thread responsive.
self.onmessage=async({data}:MessageEvent<File>)=>{
  let bitmap:ImageBitmap|undefined;
  try{
    bitmap=await createImageBitmap(data);
    const side=Math.max(bitmap.width,bitmap.height);
    // Dense screenshots have only 2–3 pixels per module. Retry at alternate
    // pixel grids with hard edges, especially when browser zoom rounded one axis.
    const targets=side<900?[side,480,380,side*1.5]:[Math.min(side,2048),1080,760];
    for(const target of new Set(targets)){
      const width=Math.round(bitmap.width*target/side);
      const height=Math.abs(bitmap.height-bitmap.width)<=2?width:Math.round(bitmap.height*target/side);
      const ctx=new OffscreenCanvas(width,height).getContext('2d');
      if(!ctx)throw new Error();
      ctx.imageSmoothingEnabled=side>900;
      ctx.fillStyle='white';
      ctx.fillRect(0,0,width,height);
      ctx.drawImage(bitmap,0,0,width,height);
      const pixels=ctx.getImageData(0,0,width,height);
      const result=jsQR(pixels.data,width,height,{inversionAttempts:'dontInvert'});
      if(result){self.postMessage(result.data);return;}
    }
    self.postMessage(null);
  }catch{
    self.postMessage(null);
  }finally{
    bitmap?.close();
  }
};
