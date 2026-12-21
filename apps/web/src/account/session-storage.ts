// Keep SDK sessions and PKCE verifiers out of both localStorage (which can be
// full on older installations) and the exportable trip and photo databases.
let opening: Promise<IDBDatabase> | undefined;
function open() {
  return opening ??= new Promise<IDBDatabase>((resolve,reject)=>{
    const request=indexedDB.open('travelmap-auth',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('session');
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>{
      request.result.onversionchange=()=>{request.result.close();opening=undefined;};
      resolve(request.result);
    };
  });
}
async function access<T>(mode:IDBTransactionMode, action:(store:IDBObjectStore)=>IDBRequest<T>) {
  const db=await open();
  return new Promise<T>((resolve,reject)=>{
    const tx=db.transaction('session',mode);
    const request=action(tx.objectStore('session'));
    tx.oncomplete=()=>resolve(request.result);
    tx.onabort=()=>reject(tx.error);
  });
}
export const sessionStorageAdapter={
  async getItem(key:string):Promise<string|null>{
    return (await access('readonly',store=>store.get(key)))??null;
  },
  async setItem(key:string,value:string){await access('readwrite',store=>store.put(value,key));},
  async removeItem(key:string){await access('readwrite',store=>store.delete(key));},
};
