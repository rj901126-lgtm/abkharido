#!/usr/bin/env node
/**
 * AbKharido Zero-Python Enterprise Security Scanner (SAST + Secret + Supply Chain)
 * Replaces external Python preflight scripts so security audits run natively on Node 20/22.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const ROOT = process.cwd();
const findings = [];
let checksPassed = 0;

function pass(gate) {
  checksPassed++;
  console.log(`✅ [PASS] ${gate}`);
}

function fail(gate, detail) {
  findings.push({ gate, detail });
  console.error(`❌ [FAIL] ${gate}: ${detail}`);
}

// 1. Enumerate git-tracked files & ensure no .env files are tracked
const trackedFiles = execSync('git ls-files', { cwd: ROOT, encoding: 'utf8' })
  .split(/\r?\n/)
  .map(f => f.trim())
  .filter(Boolean);

const trackedEnvFiles = trackedFiles.filter(f => /(^|\/)\.env($|\.(?!example$))/.test(f));
if (trackedEnvFiles.length > 0) {
  fail('Gate 1a: Untracked Secrets File Policy', `Secret env files tracked in git: ${trackedEnvFiles.join(', ')}`);
} else {
  pass('Gate 1a: No .env secret files tracked in Git');
}

// 2. Scan production source files for hardcoded secrets, legacy fallbacks & comment-newline bugs
const prodFiles = trackedFiles.filter(f =>
  (f.startsWith('src/') || f.startsWith('server/') || f.startsWith('.github/') || f.endsWith('Dockerfile') || f === 'playwright.config.js') &&
  !f.endsWith('.png') && !f.endsWith('.jpg') && !f.endsWith('.ico') && !f.endsWith('.svg')
);

const secretPatterns = [
  { name: 'Private Key Material', regex: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  { name: 'AWS Access Key ID', regex: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'Legacy Encryption Key Fallback', regex: /abkharido_default_master_encryption_key/ },
  { name: 'Legacy Hardcoded 16-Byte Salt Fallback', regex: /DATABASE_ENCRYPTION_SALT\s*\|\|\s*['"]1234567890123456['"]/ },
  { name: 'Hardcoded Admin PIN 2026 Fallback', regex: /ADMIN_SECURE_PIN\s*\|\|\s*['"]2026['"]|input\s*===\s*['"]2026['"]/ },
  { name: 'Hardcoded JWT Secret Fallback', regex: /FALLBACK_JWT_SECRET|FALLBACK_NEXTAUTH_SECRET/ },
  { name: 'Hardcoded Dummy SMTP Credentials', regex: /smtp\.ethereal\.email|testuser@ethereal\.email/ }
];

let secretHits = 0;
let newlineCommentHits = 0;
let unsafeEvalHits = 0;

for (const relPath of prodFiles) {
  const fullPath = path.join(ROOT, relPath);
  if (!fs.existsSync(fullPath)) continue;
  const content = fs.readFileSync(fullPath, 'utf8');
  const lines = content.split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    for (const pat of secretPatterns) {
      if (pat.regex.test(line)) {
        secretHits++;
        fail('Gate 1b: Hardcoded Secret / Fallback', `${pat.name} in ${relPath}:${i + 1}`);
      }
    }

    // Detect literal \n inside // single-line comments that silently swallow executable code
    if (/^\s*\/\/.*\\n\s*\S/.test(line)) {
      newlineCommentHits++;
      fail('Gate 2: Comment-Escaped Newline Trap', `Literal \\n inside single-line comment swallows code in ${relPath}:${i + 1}`);
    }

    // Detect unsafe dynamic code execution or raw dangerouslySetInnerHTML without serializeJsonLd
    if ((relPath.startsWith('src/') || relPath.startsWith('server/')) && /\beval\s*\(|new\s+Function\s*\(/.test(line)) {
      unsafeEvalHits++;
      fail('Gate 4: Code Injection Guard', `Unsafe eval/Function usage in ${relPath}:${i + 1}`);
    }
    if (relPath.startsWith('src/') && line.includes('dangerouslySetInnerHTML') && !content.includes('serializeJsonLd')) {
      unsafeEvalHits++;
      fail('Gate 4: XSS Guard', `Unguarded dangerouslySetInnerHTML in ${relPath}:${i + 1}`);
    }
  }
}

if (secretHits === 0) pass(`Gate 1b: Zero hardcoded secrets or legacy fallbacks across ${prodFiles.length} production files`);
if (newlineCommentHits === 0) pass('Gate 2: Zero comment-escaped newline traps (//...\\n)');
if (unsafeEvalHits === 0) pass('Gate 4: Zero unsafe eval() or unguarded dangerouslySetInnerHTML vectors');

// 3. Privilege Escalation & Sensitive Route Auth Gate
const authFilesToCheck = ['src/lib/serverAuth.js', 'src/app/api/auth/[...nextauth]/route.js'];
let privEscHits = 0;
for (const relPath of authFilesToCheck) {
  const content = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
  if (/9172600587|rj901126@gmail\.com|admin@abkharido\.com/.test(content)) {
    privEscHits++;
    fail('Gate 3a: Role Authorization Integrity', `Hardcoded phone/email super_admin auto-elevation found in ${relPath}`);
  }
}
if (privEscHits === 0) pass('Gate 3a: Zero hardcoded phone/email privilege auto-elevation in auth layer');

const sensitiveRoutePrefixes = ['src/app/api/admin/', 'src/app/api/finance/', 'src/app/api/staff/', 'src/app/api/payouts/'];
const sensitiveRoutes = trackedFiles.filter(f =>
  sensitiveRoutePrefixes.some(p => f.startsWith(p)) && f.endsWith('route.js') && !f.endsWith('/logout/route.js')
);
let unguardedRoutes = 0;
for (const routeFile of sensitiveRoutes) {
  const content = fs.readFileSync(path.join(ROOT, routeFile), 'utf8');
  if (!/getAuthenticatedUser|verifyAdminPin|verifyAppToken/.test(content)) {
    unguardedRoutes++;
    fail('Gate 3b: Sensitive API Route Auth', `Missing authentication guard in ${routeFile}`);
  }
}
if (unguardedRoutes === 0) pass(`Gate 3b: All ${sensitiveRoutes.length} admin/finance/staff/payout API routes enforce server auth`);

// 5. Docker Supply Chain & Non-Root Runtime Gate
for (const dockerfile of ['backend.Dockerfile', 'frontend.Dockerfile']) {
  const df = fs.readFileSync(path.join(ROOT, dockerfile), 'utf8');
  if (!/npm ci\b/.test(df)) {
    fail('Gate 5: Container Supply Chain', `${dockerfile} does not enforce locked installs via npm ci`);
  } else if (!/^USER\s+node\b/m.test(df)) {
    fail('Gate 5: Container Non-Root User', `${dockerfile} does not drop root privileges with USER node`);
  } else {
    pass(`Gate 5: ${dockerfile} enforces npm ci locked dependencies & non-root USER node`);
  }
}

// 6. Production Dependency Vulnerability Gate
try {
  const rawAudit = execSync('npm audit --omit=dev --json', { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const parsed = JSON.parse(rawAudit);
  const critCount = parsed?.metadata?.vulnerabilities?.critical || 0;
  const highCount = parsed?.metadata?.vulnerabilities?.high || 0;
  if (critCount > 0 || highCount > 0) {
    fail('Gate 6: Production npm audit', `Found ${critCount} critical and ${highCount} high vulnerabilities in production dependencies`);
  } else {
    pass(`Gate 6: Production dependency tree clean (${critCount} critical, ${highCount} high vulnerabilities)`);
  }
} catch (auditErr) {
  const stdout = auditErr.stdout ? String(auditErr.stdout) : '';
  try {
    const parsed = JSON.parse(stdout);
    const critCount = parsed?.metadata?.vulnerabilities?.critical || 0;
    const highCount = parsed?.metadata?.vulnerabilities?.high || 0;
    if (critCount > 0 || highCount > 0) {
      fail('Gate 6: Production npm audit', `Found ${critCount} critical and ${highCount} high vulnerabilities in production dependencies`);
    } else {
      pass(`Gate 6: Production dependency tree clean (0 critical, 0 high; moderate/low advisories reported only)`);
    }
  } catch {
    fail('Gate 6: Production npm audit', `Unable to parse npm audit output: ${auditErr.message}`);
  }
}

console.log('\n================================================================');
if (findings.length > 0) {
  console.error(`🚨 SECURITY AUDIT FAILED: ${findings.length} issue(s) detected.`);
  process.exit(1);
} else {
  console.log(`🛡️  SECURITY AUDIT PASSED: ${checksPassed}/${checksPassed} enterprise security gates green!`);
}
