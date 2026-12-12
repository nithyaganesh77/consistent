import fs from 'node:fs';
import { spawnSync } from 'node:child_process';

function parseEnv(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const out = {};
  for (const raw of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#') || !line.includes('=')) continue;
    const eq = line.indexOf('=');
    out[line.slice(0, eq).trim()] = line.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
  }
  return out;
}

const env = { ...parseEnv('.env.local'), ...parseEnv('.vapid.server.local') };
if (!env.CRON_SECRET || !env.VITE_SUPABASE_URL) {
  console.error('Missing CRON_SECRET (.vapid.server.local) or VITE_SUPABASE_URL (.env.local)');
  process.exit(1);
}

const esc = (s) => s.replaceAll("'", "''");

// 1. Seed secrets strictly in Supabase Vault via stdin (zero secrets in SQL migrations or CLI args)
const seedSql = `
DO $$
DECLARE
  v_id UUID;
BEGIN
  SELECT id INTO v_id FROM vault.secrets WHERE name = 'duo_cron_secret' LIMIT 1;
  IF v_id IS NULL THEN
    PERFORM vault.create_secret('${esc(env.CRON_SECRET)}', 'duo_cron_secret', 'DUO automated push dispatch secret');
  ELSE
    PERFORM vault.update_secret(v_id, '${esc(env.CRON_SECRET)}', 'duo_cron_secret', 'DUO automated push dispatch secret');
  END IF;

  SELECT id INTO v_id FROM vault.secrets WHERE name = 'duo_project_url' LIMIT 1;
  IF v_id IS NULL THEN
    PERFORM vault.create_secret('${esc(env.VITE_SUPABASE_URL)}', 'duo_project_url', 'DUO Supabase URL');
  ELSE
    PERFORM vault.update_secret(v_id, '${esc(env.VITE_SUPABASE_URL)}', 'duo_project_url', 'DUO Supabase URL');
  END IF;
END $$;
SELECT name, description FROM vault.secrets WHERE name IN ('duo_cron_secret', 'duo_project_url') ORDER BY name;
SELECT jobname, schedule, active FROM cron.job WHERE jobname LIKE 'duo-%';
SELECT public.dispatch_due_notifications_via_vault() AS pg_net_request_id;
`;

const res1 = spawnSync('npx', ['supabase', 'db', 'query', '--linked'], {
  input: seedSql,
  encoding: 'utf8',
  shell: true,
});
console.log('=== VAULT & PG_NET DISPATCH TRIGGER ===');
console.log(res1.stdout);
if (res1.stderr) console.error(res1.stderr);
if ((res1.status ?? 1) !== 0) process.exit(res1.status ?? 1);

// Wait 4 seconds for pg_net async HTTP POST to hit send-push-notifications & write dispatch audit log
await new Promise((r) => setTimeout(r, 4000));

const verifySql = `
SELECT id, trigger_source, enqueued_count, claimed_count, dispatched_count, failed_count, skipped_quiet_count, http_status, notes, created_at
FROM public.notification_dispatch_runs
ORDER BY created_at DESC
LIMIT 5;
SELECT status_code, timed_out, error_msg, created
FROM net._http_response
ORDER BY created DESC
LIMIT 3;
`;
const res2 = spawnSync('npx', ['supabase', 'db', 'query', '--linked'], {
  input: verifySql,
  encoding: 'utf8',
  shell: true,
});
console.log('=== PG_NET RESPONSE & DISPATCH AUDIT LOGS ===');
console.log(res2.stdout);
if (res2.stderr) console.error(res2.stderr);
process.exit(res2.status ?? 0);
