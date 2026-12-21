import {createClient, type User} from '@supabase/supabase-js';
import {avatars,type Account,type AuthProvider,type Callback,type Profile} from './auth';
import {sessionStorageAdapter} from './session-storage';
import {plannerCloud} from './cloud-api';

function profile(user?:User|null):Profile|null{
  if(!user)return null;
  const {nickname,avatar}=user.user_metadata??{};
  return {
    id:user.id,email:user.email??'',
    nickname:typeof nickname==='string' && nickname.trim()?nickname.trim().slice(0,24):'旅行者',
    avatar:avatars.includes(avatar)?avatar:avatars[0],
  };
}

export async function connect(settings:{url:string;key:string},callback?:Callback):Promise<Account>{
  const client=createClient(settings.url,settings.key,{
    auth:{
      flowType:'pkce',detectSessionInUrl:false,persistSession:true,autoRefreshToken:true,
      storage:sessionStorageAdapter,
    },
  });
  const {auth}=client;
  const confirm=location.origin+'/auth/confirm';
  const reset=location.origin+'/auth/reset';
  const provider:AuthProvider={
    methods:{
      async emailPassword({email,password}){
        const {error}=await auth.signInWithPassword({email,password});
        if(error)throw error;
      },
    },
    async register({email,password}){
      const {data,error}=await auth.signUp({email,password,options:{emailRedirectTo:confirm}});
      if(error)throw error;
      return data.session?'signedIn':'verify';
    },
    async resend(email){
      const {error}=await auth.resend({type:'signup',email,options:{emailRedirectTo:confirm}});
      if(error)throw error;
    },
    async requestReset(email){
      const {error}=await auth.resetPasswordForEmail(email,{redirectTo:reset});
      if(error)throw error;
    },
    async changePassword(password){
      const {error}=await auth.updateUser({password});
      if(error)throw error;
    },
    async updateProfile(nickname,avatar){
      const {error}=await auth.updateUser({data:{nickname,avatar}});
      if(error)throw error;
    },
    async signOut(){
      const {error}=await auth.signOut({scope:'local'});
      if(error)throw error;
    },
    subscribe(listener){
      const {data}=auth.onAuthStateChange((_event,session)=>listener(profile(session?.user)));
      return ()=>data.subscription.unsubscribe();
    },
  };

  let notice:Account['notice'];
  if(callback){
    notice='invalid';
    if(callback.code){
      // Only the SDK's recovery event can unlock the password reset form.
      let recovery=false;
      const {data:listener}=auth.onAuthStateChange(event=>{if(event==='PASSWORD_RECOVERY')recovery=true;});
      try {
        const {data,error}=await auth.exchangeCodeForSession(callback.code,{flowId:callback.flowId});
        if(!error && data.session)notice=recovery?'reset':'confirmed';
      } finally { listener.subscription.unsubscribe(); }
    }
  }
  const {data,error}=await auth.getSession();
  if(error)throw error;
  return {provider,user:profile(data.session?.user),notice,cloud:plannerCloud(client)};
}
