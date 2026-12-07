const crypto = require('node:crypto');
require('@next/env').loadEnvConfig(process.cwd());
function https(value) {
  try { const url=new URL(value); return url.protocol==='https:' && !/localhost|YOUR_|127\.0\.0\.1/i.test(url.hostname); } catch { return false; }
}
(async()=>{
  let keyPair=false, subject=false;
  try {
    const pair=crypto.createECDH('prime256v1'); pair.setPrivateKey(Buffer.from(process.env.VAPID_PRIVATE_KEY||'','base64url'));
    keyPair=pair.getPublicKey().equals(Buffer.from(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY||'','base64url'));
    const url=new URL(process.env.VAPID_SUBJECT||'');
    subject=!/YOUR_/i.test(url.href) && (url.protocol==='https:' || (url.protocol==='mailto:' && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(url.pathname)));
  } catch { /* Report only booleans, never private keys. */ }
  const checks={
    publicHttpsUrl:https(process.env.NEXT_PUBLIC_SITE_URL),
    supabaseUrl:https(process.env.NEXT_PUBLIC_SUPABASE_URL),
    supabasePublicKey:Boolean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
    supabaseServerKey:Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
    authenticationSecret:(process.env.SIGMA_AUTH_SECRET||'').length>=32,
    cronSecret:(process.env.CRON_SECRET||'').length>=16,
    matchingPushKeys:keyPair,pushContact:subject,
    timeZone:(()=>{try{new Intl.DateTimeFormat('en',{timeZone:process.env.SIGMA_TIMEZONE||'Asia/Kolkata'});return true;}catch{return false;}})(),
  };
  if(process.argv.includes('--live') && Object.values(checks).every(Boolean)){
    const url=process.env.NEXT_PUBLIC_SUPABASE_URL.replace(/\/+$/,'');
    const key=process.env.SUPABASE_SERVICE_ROLE_KEY;
    for(const [name,route] of [
      ['taskCategoryMigration','tasks?select=id,category&limit=0'],
      ['pushDeliveryMigration','push_deliveries?select=id,lease_until&limit=0'],
      ['pushDeviceTable','push_subscriptions?select=id,user_id,endpoint&limit=0'],
    ]){
      const response=await fetch(url+'/rest/v1/'+route,{headers:{apikey:key,Authorization:'Bearer '+key}});
      checks[name]=response.ok;
    }
    const health=await fetch(process.env.NEXT_PUBLIC_SITE_URL.replace(/\/+$/,'')+'/api/push').then((r)=>r.json());
    checks.deployedPushConfigured=health.enabled===true;
  }
  console.log(JSON.stringify({ready:Object.values(checks).every(Boolean),checks,note:'Real iPhone and Android notification delivery must also be tested before launch.'},null,2));
  if(!Object.values(checks).every(Boolean))process.exitCode=1;
})().catch(()=>{console.error('A production connectivity check failed. Check configuration and access.');process.exitCode=1;});
