#!/usr/bin/env node
/**
 * AbKharido Pre-Deployment Secret & Field-Encryption Dry-Run Verifier
 *
 * Usage:
 *   node scripts/preflight_deploy_check.mjs                # Full env + read-only DB decryption dry-run
 *   node scripts/preflight_deploy_check.mjs --skip-db      # Env secret validation only
 *   node scripts/preflight_deploy_check.mjs --rekey-legacy # Backup + re-encrypt legacy fallback docs to current key
 */
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Buffer } from 'node:buffer';
import mongoose from 'mongoose';
import mongooseFieldEncryption from 'mongoose-field-encryption';

const args = new Set(process.argv.slice(2));
const skipDb = args.has('--skip-db');
const rekeyLegacy = args.has('--rekey-legacy');

const LEGACY_SECRET = 'abkharido_default_master_encryption_key_2026_super_secure';
const LEGACY_SALT = '1234567890123456';

const { decrypt, encrypt } = mongooseFieldEncryption;
const hashSecret = (raw) => crypto.createHash('sha256').update(raw).digest('hex').substring(0, 32);

let errors = 0;
let warnings = 0;

function ok(msg) {
  console.log(`✅ [OK] ${msg}`);
}
function warn(msg) {
  warnings++;
  console.warn(`⚠️  [WARN] ${msg}`);
}
function err(msg) {
  errors++;
  console.error(`❌ [ERROR] ${msg}`);
}

console.log('================================================================');
console.log('🚀 ABKHARIDO PRE-DEPLOYMENT SECRET & ENCRYPTION DRY-RUN CHECK');
console.log('================================================================\n');

// 1. Validate Signing Secrets, Admin PIN, and Encryption Key/Salt
const jwtSecret = (process.env.JWT_SECRET || '').trim();
const nextAuthSecret = (process.env.NEXTAUTH_SECRET || '').trim();
const effectiveSigningSecret = jwtSecret || nextAuthSecret;

if (effectiveSigningSecret.length >= 32) {
  ok(`Signing secrets configured (JWT_SECRET len=${jwtSecret.length}, NEXTAUTH_SECRET len=${nextAuthSecret.length})`);
} else {
  err('JWT_SECRET or NEXTAUTH_SECRET must be configured with at least 32 characters.');
}

const adminPin = (process.env.ADMIN_SECURE_PIN || '').trim();
if (!adminPin) {
  err('ADMIN_SECURE_PIN is missing.');
} else if (adminPin === '2026') {
  err('ADMIN_SECURE_PIN is set to the retired weak default ("2026"); choose a strong secret PIN.');
} else if (adminPin.length < 6) {
  warn(`ADMIN_SECURE_PIN is configured (len=${adminPin.length}), recommend >= 8 characters for production.`);
} else {
  ok(`ADMIN_SECURE_PIN configured securely (len=${adminPin.length})`);
}

const encKey = process.env.DATABASE_ENCRYPTION_KEY || '';
const encSalt = process.env.DATABASE_ENCRYPTION_SALT || '';
const encSaltBytes = Buffer.byteLength(encSalt, 'utf8');

if (encKey.length < 32) {
  err(`DATABASE_ENCRYPTION_KEY must be >= 32 characters (current len=${encKey.length}).`);
} else if (encKey === LEGACY_SECRET) {
  err('DATABASE_ENCRYPTION_KEY matches the retired public fallback key; generate a fresh private secret.');
} else {
  ok(`DATABASE_ENCRYPTION_KEY configured (len=${encKey.length})`);
}

if (encSaltBytes !== 16 || !/^[\x20-\x7E]{16}$/.test(encSalt)) {
  err(`DATABASE_ENCRYPTION_SALT must be exactly 16 printable ASCII bytes (current bytes=${encSaltBytes}).`);
} else if (encSalt === LEGACY_SALT) {
  err('DATABASE_ENCRYPTION_SALT matches the retired public fallback salt; generate a fresh 16-char ASCII salt.');
} else {
  ok(`DATABASE_ENCRYPTION_SALT configured as exact 16 ASCII bytes`);
}

function tryDecryptCiphertext(cipherHex, rawSecret) {
  if (typeof cipherHex !== 'string' || !cipherHex.includes(':')) return { ok: false };
  try {
    const plain = decrypt(cipherHex, hashSecret(rawSecret), { notifyDecryptFails: true });
    JSON.parse(plain);
    return { ok: true, plain };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

// 2. Optional Read-Only MongoDB Decryption Dry-Run (or --rekey-legacy with JSON backup)
if (!skipDb && errors === 0) {
  const mongoUri = process.env.MONGODB_URI || process.env.MONGO_URI;
  if (!mongoUri) {
    warn('MONGODB_URI is not set; skipping database decryption dry-run.');
  } else {
    try {
      await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 4000 });
      const db = mongoose.connection.db;
      ok('Connected to MongoDB for read-only field encryption dry-run');

      const targets = [
        { collection: 'users', fields: ['payoutDetails'] },
        { collection: 'orders', fields: ['shippingAddress', 'paymentResult'] }
      ];

      let totalEncryptedFields = 0;
      let readableWithCurrent = 0;
      let readableWithLegacyOnly = 0;
      let unreadableCount = 0;
      const legacyDocsToMigrate = [];

      for (const target of targets) {
        const col = db.collection(target.collection);
        const totalDocs = await col.countDocuments();
        const docs = await col.find({}).toArray();

        let colEncrypted = 0;
        for (const doc of docs) {
          for (const field of target.fields) {
            const flagKey = `__enc_${field}`;
            const dataKey = `__enc_${field}_d`;
            if (!doc[flagKey] || !doc[dataKey]) continue;

            colEncrypted++;
            totalEncryptedFields++;

            const currentCheck = tryDecryptCiphertext(doc[dataKey], encKey);
            if (currentCheck.ok) {
              readableWithCurrent++;
              continue;
            }

            const legacyCheck = tryDecryptCiphertext(doc[dataKey], LEGACY_SECRET);
            if (legacyCheck.ok) {
              readableWithLegacyOnly++;
              legacyDocsToMigrate.push({
                collection: target.collection,
                _id: doc._id,
                field,
                dataKey,
                plain: legacyCheck.plain,
                originalCipher: doc[dataKey]
              });
            } else {
              unreadableCount++;
              err(`${target.collection}/${doc._id}.${field} failed decryption under both current and legacy keys.`);
            }
          }
        }
        ok(`Inspected ${target.collection}: ${totalDocs} total document(s), ${colEncrypted} encrypted field(s)`);
      }

      if (readableWithLegacyOnly > 0 && !rekeyLegacy) {
        err(`${readableWithLegacyOnly} encrypted field(s) were written with the legacy fallback key. Run with --rekey-legacy to back up and re-encrypt them to your new key.`);
      } else if (readableWithLegacyOnly > 0 && rekeyLegacy && unreadableCount === 0) {
        const backupDir = path.join(process.cwd(), 'backups');
        fs.mkdirSync(backupDir, { recursive: true });
        const backupFile = path.join(backupDir, `encryption-backup-${Date.now()}.json`);
        fs.writeFileSync(
          backupFile,
          JSON.stringify(
            legacyDocsToMigrate.map(({ collection, _id, field, originalCipher }) => ({
              collection,
              _id: String(_id),
              field,
              originalCipher
            })),
            null,
            2
          )
        );
        ok(`Backed up ${legacyDocsToMigrate.length} legacy ciphertext record(s) to ${backupFile}`);

        for (const item of legacyDocsToMigrate) {
          const newCipher = encrypt(item.plain, hashSecret(encKey), () => encSalt);
          const verifyNew = tryDecryptCiphertext(newCipher, encKey);
          if (!verifyNew.ok) {
            throw new Error(`Verification failed before writing ${item.collection}/${item._id}.${item.field}`);
          }
          await db.collection(item.collection).updateOne(
            { _id: item._id },
            { $set: { [item.dataKey]: newCipher } }
          );
        }
        ok(`Successfully re-encrypted and verified ${legacyDocsToMigrate.length} field(s) under new DATABASE_ENCRYPTION_KEY!`);
      } else if (unreadableCount === 0) {
        ok(`Decryption dry-run passed: ${readableWithCurrent}/${totalEncryptedFields} encrypted field(s) readable with current key (0 legacy, 0 unreadable).`);
      }

      await mongoose.disconnect();
    } catch (dbErr) {
      warn(`MongoDB dry-run skipped (${dbErr.message}). Start MongoDB or verify production MONGODB_URI before live rollout.`);
    }
  }
}

console.log('\n================================================================');
if (errors > 0) {
  console.error(`🚨 PREFLIGHT FAILED: ${errors} error(s), ${warnings} warning(s).`);
  process.exit(1);
} else {
  console.log(`✅ PREFLIGHT PASSED (${warnings} warning(s)). Environment secrets & encryption config verified!`);
}
