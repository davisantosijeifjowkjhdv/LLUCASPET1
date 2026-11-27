import 'dotenv/config';
import {createClient} from '@supabase/supabase-js';
export const supabaseUrl=(process.env.SUPABASE_URL||'').replace(/\/$/,'');
export const supabaseKey=process.env.SUPABASE_PUBLISHABLE_KEY||process.env.SUPABASE_ANON_KEY;
if(!supabaseUrl||!supabaseKey)throw new Error('Missing Supabase URL or publishable key');
const url=new URL(supabaseUrl);
if(url.protocol!=='https:'&&!(process.env.NODE_ENV!=='production'&&url.protocol==='http:'&&['localhost','127.0.0.1'].includes(url.hostname)))throw new Error('HTTPS required');
if(!supabaseKey.startsWith('sb_publishable_')){let role;try{role=JSON.parse(Buffer.from(supabaseKey.split('.')[1],'base64url').toString()).role}catch{}if(role!=='anon')throw new Error('Only publishable or anon key allowed')}
export function createSupabaseClient(token){return createClient(supabaseUrl,supabaseKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},...(token?{global:{headers:{Authorization:'Bearer '+token}}}:{})})}
