import {useEffect,useRef,useState,type FormEvent} from 'react';
import {Check,ChevronRight,Eye,EyeOff,Import,KeyRound,LogOut,Mail,MapPin,Mountain,Trees,UserRound,Waves,X,Star} from 'lucide-react';
import {GuestImport} from './GuestImport';
import {account,authMessage,avatars,type Profile} from './auth';
import {flushPlanner,usePlannerStatus} from '../services/planner-storage';
import {useTripsStore} from '../stores/trips-store';
import {useMemories} from '../memories/store';
import './account.css';
import {SyncPanel} from './SyncPanel';
import {useCloudSync} from './planner-sync';

const titles={
  login:'登录 TravelMap',register:'创建账号',forgot:'找回密码',reset:'设置新密码',
  verify:'请验证邮箱',sent:'查看重置邮件',profile:'我的账号',invalid:'链接已失效',guest:'导入游客数据',
};
type Screen=keyof typeof titles;
const symbols={山:Mountain,海:Waves,林:Trees,星:Star};
const beta=import.meta.env.VITE_PUBLIC_AUTH_EMAILS!=='true';
function Avatar({value}:{value:string}){
  const Symbol=symbols[value as keyof typeof symbols]??Mountain;
  return <span aria-hidden="true" className="account-avatar" data-avatar={value}><Symbol size={19}/></span>;
}

async function readyToSwitch(){
  if(useMemories.getState().busy || !useTripsStore.getState().flush())return false;
  await flushPlanner();
  return usePlannerStatus.getState().phase==='saved' && !useMemories.getState().busy;
}

export function AccountControl(){
  const {provider,notice}=account;
  const sync=useCloudSync(s=>s.phase);
  const [user,setUser]=useState(account.user);
  const [changed,setChanged]=useState(false);
  const [screen,setScreen]=useState<Screen|null>(()=>notice==='reset'?'reset':notice==='invalid'?'invalid':notice==='confirmed'?'profile':null);
  useEffect(()=>{
    function open(){if(user)setScreen('profile');}
    window.addEventListener('travelmap:sync-panel',open);
    return ()=>window.removeEventListener('travelmap:sync-panel',open);
  },[user]);
  useEffect(()=>{
    if(!provider)return;
    let active=true;
    const stop=provider.subscribe(next=>{
      if(next?.id===account.user?.id){
        setUser(next);
        return;
      }
      // Re-initialize all stores together. Never change the namespace of a
      // live planner, including when a different tab signs out.
      void readyToSwitch().then(ok=>{
        if(!active)return;
        if(ok)location.reload();
        else {setScreen(null);setChanged(true);}
      });
    });
    return ()=>{active=false;stop();};
  },[provider]);
  return <>
    <button type="button" className="account-trigger" data-logged-in={!!user} aria-haspopup="dialog"
      data-attention={!!user&&['conflict','incoming','invalid','large','failed','stale'].includes(sync)}
      aria-label={user?'我的账号':'登录或注册'} title={user?.nickname??'登录或注册'}
      onClick={()=>setScreen(user?'profile':'login')}>
      {user?<Avatar value={user.avatar}/>:<><UserRound size={16}/><span>登录</span></>}
    </button>
    {changed&&<div className="planner-warning" role="alert">账号状态已变化。请先完成保存或备份，再刷新页面。</div>}
    {screen&&<AccountDialog initial={screen} user={user} close={()=>setScreen(null)}/>}
  </>;
}

function AccountDialog({initial,user,close}:{initial:Screen;user:Profile|null;close:()=>void}){
  const {provider}=account;
  const dialog=useRef<HTMLDialogElement>(null);
  const [screen,setScreen]=useState(initial);
  const [email,setEmail]=useState(user?.email??'');
  const [password,setPassword]=useState('');
  const [repeat,setRepeat]=useState('');
  const [visible,setVisible]=useState(false);
  const [name,setName]=useState(user?.nickname??'');
  const [avatar,setAvatar]=useState(user?.avatar??avatars[0]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [message,setMessage]=useState(account.notice==='confirmed'?'邮箱已验证，欢迎加入 TravelMap。':'');
  const [cooldown,setCooldown]=useState(0);
  const signIn=provider?.methods.emailPassword;
  const hasPassword=['login','register','reset'].includes(screen);
  const newPassword=screen==='register'||screen==='reset';
  const allowClose=screen!=='reset'&&!busy;
  useEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    if(account.notice!=='unavailable')account.notice=undefined;
    return ()=>el.close();
  },[]);
  useEffect(()=>{
    if(cooldown===0)return;
    const timer=setTimeout(()=>setCooldown(s=>s-1),1000);
    return ()=>clearTimeout(timer);
  },[cooldown]);
  function go(next:Screen){
    setScreen(next);setError('');setMessage('');setPassword('');setRepeat('');setVisible(false);
  }
  async function run(action:()=>Promise<void>){
    if(busy||!provider)return;
    setBusy(true);setError('');setMessage('');
    try{await action();}
    catch(e){
      if((e as {code?:string})?.code==='email_not_confirmed')go('verify');
      else setError(authMessage(e));
    }finally{setBusy(false);}
  }
  async function switchSession(action:()=>Promise<unknown>){
    if(!await readyToSwitch()){
      setError('请先完成照片导入或行程保存，再切换账号。');
      return;
    }
    await action();
  }
  function submit(event:FormEvent){
    event.preventDefault();
    if(!provider)return;
    const address=email.trim();
    if(newPassword && password!==repeat){setError('两次密码不一致。');return;}
    if(newPassword && password.length<8){setError('密码至少需要 8 个字符。');return;}
    void run(async()=>{
      if(screen==='login'&&signIn)await switchSession(()=>signIn({email:address,password}));
      if(screen==='register')await switchSession(async()=>{
        if(await provider.register({email:address,password})==='verify'){
          go('verify');setCooldown(60);
        }
      });
      if(screen==='forgot'){
        await provider.requestReset(address);go('sent');setCooldown(60);
      }
      if(screen==='reset'){
        await provider.changePassword(password);go('profile');setMessage('密码已更新。');
      }
      if(screen==='profile'){
        if(!name.trim()){setError('请填写昵称。');return;}
        await provider.updateProfile(name.trim(),avatar);
        setName(name.trim());setMessage('个人资料已保存。');
      }
      if(screen==='verify'||screen==='sent'){
        if(cooldown)return;
        if(screen==='verify')await provider.resend(address);
        else await provider.requestReset(address);
        setCooldown(60);setMessage('请查看收件箱或垃圾邮件。');
      }
    });
  }
  const logOut=()=>void run(()=>switchSession(()=>provider!.signOut()));
  return <dialog ref={dialog} className="account-dialog" aria-labelledby="account-title"
    onCancel={e=>{e.preventDefault();if(allowClose)close();}}
    onClick={e=>{if(allowClose&&e.target===e.currentTarget)close();}}>
    <div className="account-body">
      <header>
        <span className="account-logo">{screen==='verify'||screen==='sent'?<Mail/>:screen==='reset'?<KeyRound/>:<Mountain/>}</span>
        <h2 id="account-title">{titles[screen]}</h2>
        {screen!=='reset'&&<button type="button" className="account-close" aria-label="关闭账号窗口" disabled={busy} onClick={close}><X size={20}/></button>}
      </header>
      {!provider?<div className="account-offline">
        <p>{account.notice==='unavailable'?'账号服务暂不可用，请稍后再试。':'此站点尚未启用账号服务。'}</p>
        <button className="account-primary" onClick={close}>继续以游客身份使用</button>
      </div>:screen==='guest'&&user?<GuestImport email={user.email} back={()=>go('profile')} close={close} busy={busy} setBusy={setBusy}/>:<form onSubmit={submit}>
        <fieldset disabled={busy}>
          {beta&&['login','register','forgot'].includes(screen)&&<div className="account-beta">
            <strong>账号内测中</strong>
            <span>已有账号可登录。注册和重置邮件暂仅发送给项目团队成员。</span>
            {!user&&<button type="button" onClick={close}>继续以游客身份使用</button>}
          </div>}
          {screen==='invalid'?<>
            <p>请在申请邮件的浏览器中打开最新链接。</p>
            <button className="account-primary" type="button" onClick={()=>go('forgot')}>重新找回密码</button>
            <button type="button" onClick={()=>go(user?'profile':'login')}>{user?'返回账号':'返回登录'}</button>
          </>:screen==='verify'||screen==='sent'?<>
            <p>请在当前浏览器中打开 <strong>{email}</strong> 收到的{screen==='verify'?'验证':'重置'}链接。</p>
            <button className="account-primary" type="submit" disabled={cooldown>0}>重新发送{cooldown>0?' · '+cooldown+' 秒':''}</button>
            <button type="button" onClick={()=>go(user?'profile':'login')}>{user?'返回账号':'返回登录'}</button>
          </>:screen==='profile'&&user?<>
            <p>{user.email}</p>
            <div className="avatar-options" role="group" aria-label="选择头像">{avatars.map(item=>
              <button type="button" key={item} aria-label={item+'头像'} aria-pressed={item===avatar} onClick={()=>setAvatar(item)}><Avatar value={item}/></button>)}</div>
            <label>昵称<input value={name} onChange={e=>setName(e.target.value)} autoComplete="nickname" required maxLength={24}/></label>
            <button type="submit" className="account-primary" disabled={name.trim()===user.nickname&&avatar===user.avatar}>保存资料</button>
            <SyncPanel/>
            <button className="guest-entry" type="button" onClick={()=>go('guest')}><Import size={17}/>导入游客数据<ChevronRight size={16}/></button>
            <div className="account-links"><button type="button" onClick={()=>go('forgot')}><KeyRound size={15}/>重置密码</button>
              <button type="button" onClick={logOut}><LogOut size={15}/>退出登录</button></div>
          </>:<>
            {screen!=='reset'&&<label>邮箱<input type="email" required placeholder="name@example.com" autoComplete="email" maxLength={254}
              value={email} onChange={e=>setEmail(e.target.value)} readOnly={!!user}/></label>}
            {hasPassword&&<label>{screen==='reset'?'新密码':'密码'}<span className="account-password">
              <input type={visible?'text':'password'} required autoComplete={newPassword?'new-password':'current-password'}
                value={password} placeholder={newPassword?'至少 8 个字符':'输入密码'} onChange={e=>setPassword(e.target.value)}/>
              <button type="button" aria-label={visible?'隐藏密码':'显示密码'} onClick={()=>setVisible(v=>!v)}>{visible?<EyeOff size={17}/>:<Eye size={17}/>}</button>
            </span></label>}
            {newPassword&&<label>确认密码<input type={visible?'text':'password'} required autoComplete="new-password" value={repeat} placeholder="再次输入密码" onChange={e=>setRepeat(e.target.value)}/></label>}
            {screen==='login'&&<button className="account-forgot" type="button" onClick={()=>go('forgot')}>忘记密码？</button>}
            <button className="account-primary" type="submit">{busy?'请稍候…':screen==='register'?'注册':screen==='forgot'?'发送重置邮件':screen==='reset'?'更新密码':'登录'}</button>
            {screen==='reset'?<button type="button" onClick={logOut}>取消并退出</button>:
              <button type="button" onClick={()=>go(user?'profile':screen==='login'?'register':'login')}>{user?'返回账号':screen==='login'?'没有账号？注册':screen==='forgot'?'返回登录':'已有账号？登录'}</button>}
          </>}
        </fieldset>
        {error&&<p role="alert">{error}</p>}
        {message&&<p role="status"><Check size={15}/>{message}</p>}
        {(screen==='login'||screen==='register')&&<p className="account-note"><MapPin size={15}/>登录后自动同步账号内的行程、草稿、计划和收藏。游客数据和照片留在本机。</p>}
      </form>}
    </div>
  </dialog>;
}
