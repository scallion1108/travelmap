export type Profile = {id:string;email:string;nickname:string;avatar:string};
export const avatars=['山','海','林','星'] as const;
export type AuthMethods = {
  emailPassword:{email:string;password:string};
  emailCode:{email:string;code:string};
  usernamePassword:{username:string;password:string};
};
export type SignInMethods = {
  [K in keyof AuthMethods]?: (credentials:AuthMethods[K])=>Promise<void>
};
export interface AuthProvider {
  methods: SignInMethods;
  register(input:AuthMethods['emailPassword']):Promise<'verify'|'signedIn'>;
  resend(email:string):Promise<void>;
  requestReset(email:string):Promise<void>;
  changePassword(password:string):Promise<void>;
  updateProfile(nickname:string, avatar:string):Promise<void>;
  signOut():Promise<void>;
  subscribe(listener:(user:Profile|null)=>void):()=>void;
}
export type Callback = {code:string;flowId?:string};
export type Account = {
  provider?:AuthProvider;
  cloud?:import('./cloud-api').PlannerCloud;
  user:Profile|null;
  notice?:'confirmed'|'reset'|'invalid'|'unavailable';
};

export function authMessage(error:unknown) {
  const {code,status,name}=error as {code?:string;status?:number;name?:string}??{};
  if(status===429)return '请求过于频繁，请稍后再试。';
  if(name==='AuthRetryableFetchError'||name==='TypeError')return '暂时无法连接账号服务，请检查网络后重试。';
  switch(code){
    case 'invalid_credentials':return '邮箱或密码不正确，请重新输入。';
    case 'email_not_confirmed':return '请先前往邮箱完成验证。';
    case 'weak_password':return '密码强度不足，请使用更长且不易猜测的密码。';
    case 'same_password':return '请使用与原密码不同的新密码。';
    case 'email_address_not_authorized':return '邮件服务尚未对外开放，请联系站点管理员。';
    case 'email_address_invalid':return '请检查邮箱地址。';
    case 'signup_disabled':return '注册暂未开放。';
    case 'user_already_exists':return '请检查邮箱，或尝试登录和找回密码。';
    case 'session_not_found':return '登录已过期，请重新登录。';
    default:return '账号操作未完成，请稍后重试。';
  }
}

export function config(url?:string,key?:string){
  if(!url || !key || !/^sb_publishable_[\w-]+$/.test(key))return;
  try{
    const endpoint=new URL(url);
    if(endpoint.protocol!=='https:'||endpoint.username||endpoint.password||endpoint.pathname!=='/'||endpoint.hash||endpoint.search)return;
    return {url:endpoint.origin,key};
  }catch{return;}
}

export function readCallback(location:Location):Callback|undefined {
  if(!['/auth/confirm','/auth/reset'].includes(location.pathname))return;
  const query=new URLSearchParams(location.search);
  history.replaceState(null,'','/');
  return {code:query.get('code')??'',flowId:query.get('sb_flow_id')??undefined};
}

export let account:Account={user:null};
export async function initializeAccount(){
  const callback=readCallback(window.location);
  const settings=config(import.meta.env.VITE_SUPABASE_URL?.trim(),import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim());
  if(!settings){
    if(callback)account.notice='unavailable';
    return;
  }
  try {
    const {connect}=await import('./supabase');
    account=await connect(settings,callback);
  }catch{
    account={user:null,notice:'unavailable'};
  }
}

// The namespace is fixed until a full workspace reload. A late save can
// never land in another user's DB during an auth event.
export function localNamespace(name:string){
  return account.user ? name+':'+account.user.id : name;
}
