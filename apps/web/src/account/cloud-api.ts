import type {SupabaseClient} from '@supabase/supabase-js';

export interface CloudVersion {revision:string; updated_at:string}
export interface CloudRow extends CloudVersion {payload:string}
export interface PlannerCloud {
  read(owner:string, known?:string):Promise<CloudVersion|CloudRow|null>;
  write(owner:string, expected:string|null, payload:string):Promise<CloudVersion|null>;
}

const columns='revision,updated_at';
function version(row:CloudVersion) {
  if(!row?.revision || !Number.isFinite(Date.parse(row.updated_at)))throw new Error('Invalid workspace revision');
  return {revision:row.revision,updated_at:row.updated_at};
}

export function plannerCloud(client:SupabaseClient):PlannerCloud {
  const table=()=>client.from('planner_workspaces');
  return {
    async read(owner,known){
      const signal=AbortSignal.timeout(15000);
      if(known){
        const {data,error}=await table().select(columns).eq('user_id',owner).abortSignal(signal);
        if(error)throw error;
        if(!Array.isArray(data))throw new Error('Invalid response');
        if(!data.length)return null;
        if(data[0].revision===known)return version(data[0]);
      }
      const {data,error}=await table().select('revision,updated_at,payload').eq('user_id',owner).abortSignal(signal);
      if(error)throw error;
      if(!Array.isArray(data))throw new Error('Invalid response');
      if(!data.length)return null;
      return {...version(data[0]),payload:data[0].payload};
    },
    async write(owner,expected,payload){
      // Never upsert. Another device can win both a first insert and a later edit.
      const mutation=expected
        ?table().update({payload}).eq('user_id',owner).eq('revision',expected)
        :table().insert({user_id:owner,payload});
      const {data,error}=await mutation.select(columns).abortSignal(AbortSignal.timeout(20000));
      if(error?.code==='23505')return null;
      if(error)throw error;
      if(!Array.isArray(data))throw new Error('Invalid response');
      return data.length?version(data[0]):null;
    },
  };
}
