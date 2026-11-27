import {createSupabaseClient} from './infra/supabase.js';
const client=createSupabaseClient();let failed=false;
for(const table of ['users','pets','health','reminders','groups','group_members','lost_pets','password_resets']){const {error}=await client.from(table).select('id',{head:true}).limit(1);console.log(table,error?'unavailable: '+error.code:'read endpoint reachable');if(error)failed=true}
console.log('Read-only anonymous probe. RLS may deny access by design; no accounts or records created.');process.exitCode=failed?1:0;
