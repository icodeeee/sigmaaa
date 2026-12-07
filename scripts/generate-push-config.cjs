const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

(async () => {
  const target = path.join(__dirname, '../.sigma-data/production-push.env');
  if (fs.existsSync(target)) { console.log('Existing configuration kept: ' + target); return; }
  const { generateVAPIDKeys } = await import('web-push');
  const pair = generateVAPIDKeys();
  const values = {
    NEXT_PUBLIC_VAPID_PUBLIC_KEY: pair.publicKey,
    VAPID_PRIVATE_KEY: pair.privateKey,
    VAPID_SUBJECT: process.env.VAPID_SUBJECT || 'mailto:YOUR_CONTACT_EMAIL',
    CRON_SECRET: process.env.CRON_SECRET || crypto.randomBytes(32).toString('base64url'),
    SIGMA_AUTH_SECRET: process.env.SIGMA_AUTH_SECRET || crypto.randomBytes(48).toString('base64url'),
    SIGMA_TIMEZONE: 'Asia/Kolkata',
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL || 'https://YOUR_PRODUCTION_DOMAIN',
    NEXT_PUBLIC_SUPABASE_URL: '',
    NEXT_PUBLIC_SUPABASE_ANON_KEY: '',
    SUPABASE_SERVICE_ROLE_KEY: '',
  };
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, Object.entries(values).map(([key,value])=>key+'='+value).join('\n')+'\n', { flag:'wx',mode:0o600 });
  console.log('Deployment keys saved privately to: ' + target);
  console.log('Fill in the contact email, live domain and Supabase settings before adding these variables to Vercel Production. Keep the private key stable across deployments.');
})().catch((error)=>{console.error(error.message);process.exitCode=1;});
