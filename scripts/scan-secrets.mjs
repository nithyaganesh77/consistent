#!/usr/bin/env node
/**
 * Pre-deployment secret & credential leak scanner.
 * Scans source files and compiled dist/ bundle to guarantee zero server secrets
 * (Supabase service_role, VAPID private key, OAuth secrets, Cloudflare tokens) leak.
 */
import fs from 'node:fs';
import path from 'node:path';

const SCAN_DIRS = ['src', 'public', 'supabase', 'dist'];
const PATTERNS = [
  { name: 'Supabase service_role key', regex: /service_role["'\s:=]+eyJ[A-Za-z0-9._-]{20,}/i },
  { name: 'Supabase secret key (sb_secret_)', regex: /sb_secret_[A-Za-z0-9_-]{12,}/ },
  { name: 'Private PEM key', regex: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  { name: 'Hardcoded VAPID private key value', regex: /VAPID_PRIVATE_KEY\s*=\s*[A-Za-z0-9_-]{20,}/ },
  { name: 'Google OAuth Client Secret', regex: /GOCSPX-[A-Za-z0-9_-]{16,}/ },
  { name: 'Cloudflare API Token literal', regex: /CLOUDFLARE_API_TOKEN\s*=\s*[A-Za-z0-9_-]{20,}/ },
];

const findings = [];

function walk(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      walk(full);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (!['.ts', '.tsx', '.js', '.mjs', '.json', '.html', '.css', '.sql', '.toml'].includes(ext)) continue;
      const content = fs.readFileSync(full, 'utf8');
      for (const p of PATTERNS) {
        if (p.regex.test(content)) {
          findings.push({ file: full, issue: p.name });
        }
      }
    }
  }
}

for (const d of SCAN_DIRS) {
  walk(path.resolve(process.cwd(), d));
}

if (findings.length > 0) {
  console.error('❌ Potential exposed secret(s) detected:');
  for (const f of findings) {
    console.error(`   - ${f.issue} in ${f.file}`);
  }
  process.exit(1);
}

console.log('✅ Secret scan clean: 0 exposed server secrets across src/, public/, supabase/, and dist/.');
