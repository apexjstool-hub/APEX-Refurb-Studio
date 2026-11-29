import { createClient } from 'npm:@supabase/supabase-js@2';
Deno.serve(async (request) => {
 const headers = {'Content-Type':'application/json','Cache-Control':'no-store'};
 const fail = (code:number,message:string) => new Response(JSON.stringify({ok:false,error:message}),{status:code,headers});
 if (request.method !== 'POST') return fail(405,'POST required');
 const authorization=request.headers.get('Authorization')||'';
 if (!/^Bearer\s+\S+$/.test(authorization)) return fail(401,'Staff login required');
 const url=Deno.env.get('SUPABASE_URL')||'';
 const key=Deno.env.get('SUPABASE_ANON_KEY')||'';
 if(!url||!key)return fail(503,'Final QC not configured');
 const sb=createClient(url,key,{global:{headers:{Authorization:authorization}},auth:{persistSession:false,autoRefreshToken:false}});
 const {data:userResult,error:authError}=await sb.auth.getUser(authorization.replace(/^Bearer\s+/i,''));
 if(authError||!userResult.user)return fail(401,'Invalid or expired staff session');
 let body:Record<string,unknown>;
 try{const raw=await request.text();if(raw.length>32768)return fail(413,'Report too large');body=JSON.parse(raw);}catch{return fail(400,'Invalid JSON');}
 if(!body||Array.isArray(body)||typeof body!=='object')return fail(400,'Invalid report');
 const {data,error}=await sb.rpc('apex_final_qc',{p_request:body});
 if(error)return fail(error.code==='42501'?403:error.code==='22023'?400:409,error.message);
 return new Response(JSON.stringify(data),{status:200,headers});
});
