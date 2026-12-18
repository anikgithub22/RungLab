#!/usr/bin/env tsx
/**
 * RungLab Offline License Token Generator (Maintainer CLI)
 * --------------------------------------------------------
 * Generates ECDSA P-256 signing keypairs and cryptographically signed
 * `RLPREM1.<payload>.<signature>` offline tokens for air-gapped customers.
 *
 * Usage:
 *   1. Generate your private signing key + SPKI public key (run once, keep private key offline):
 *        npm run license:keygen
 *
 *   2. Sign a customer offline license token:
 *        npm run license:sign -- --email engineer@plant.com --days 365
 *        npm run license:sign -- --email engineer@plant.com              # perpetual
 *
 *   3. Verify an existing offline token:
 *        npx tsx scripts/generate-offline-token.ts verify --token RLPREM1....
 */

import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const DEFAULT_KEYS_DIR = path.resolve(process.cwd(), '.runglab-keys');
const DEFAULT_PRIVATE_KEY_PATH = path.join(
  DEFAULT_KEYS_DIR,
  'offline-signing-private.pem'
);
const DEFAULT_PUBLIC_B64_PATH = path.join(
  DEFAULT_KEYS_DIR,
  'offline-public-key.spki.b64'
);

function parseArgs(argv: string[]): {
  command: string;
  flags: Record<string, string | boolean>;
} {
  const [first, ...rest] = argv;
  const command =
    first && !first.startsWith('--') ? first.toLowerCase() : 'sign';
  const tokens = first && !first.startsWith('--') ? rest : argv;

  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < tokens.length; i++) {
    const arg = tokens[i];
    if (!arg.startsWith('--')) continue;
    const eqIdx = arg.indexOf('=');
    if (eqIdx !== -1) {
      flags[arg.slice(2, eqIdx)] = arg.slice(eqIdx + 1);
    } else {
      const key = arg.slice(2);
      const next = tokens[i + 1];
      if (next && !next.startsWith('--')) {
        flags[key] = next;
        i++;
      } else {
        flags[key] = true;
      }
    }
  }
  return { command, flags };
}

function generateLicenseId(): string {
  const seg = () => crypto.randomBytes(2).toString('hex').toUpperCase();
  return `RLPREM-${seg()}-${seg()}-${seg()}`;
}

function runKeygen(flags: Record<string, string | boolean>) {
  const outDir =
    typeof flags['out-dir'] === 'string'
      ? path.resolve(flags['out-dir'])
      : DEFAULT_KEYS_DIR;
  const force = Boolean(flags.force);

  const privPath = path.join(outDir, 'offline-signing-private.pem');
  const pubPath = path.join(outDir, 'offline-public-key.spki.b64');

  if (!force && (fs.existsSync(privPath) || fs.existsSync(pubPath))) {
    console.error(
      `Keys already exist in ${outDir}. Pass --force to overwrite (warning: existing offline tokens will no longer verify if replaced).`
    );
    process.exit(1);
  }

  fs.mkdirSync(outDir, { recursive: true });

  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', {
    namedCurve: 'P-256',
  });

  const privPem = privateKey.export({ format: 'pem', type: 'pkcs8' }) as string;
  const pubSpkiDer = publicKey.export({ format: 'der', type: 'spki' }) as Buffer;
  const pubSpkiB64 = pubSpkiDer.toString('base64');

  fs.writeFileSync(privPath, privPem, { encoding: 'utf8', mode: 0o600 });
  fs.writeFileSync(pubPath, `${pubSpkiB64}\n`, { encoding: 'utf8' });

  console.log('Generated ECDSA P-256 offline license keypair:');
  console.log(`  Private key (KEEP SECRET & OFFLINE): ${privPath}`);
  console.log(`  Public SPKI Base64 file:             ${pubPath}`);
  console.log('');
  console.log('Add this public key to your build/server environment (never share the private key):');
  console.log(`  VITE_RUNGLAB_OFFLINE_PUBLIC_KEY="${pubSpkiB64}"`);
  console.log(`  RUNGLAB_OFFLINE_PUBLIC_KEY="${pubSpkiB64}"`);
}

function loadPrivateKey(flags: Record<string, string | boolean>): crypto.KeyObject {
  const envPem = process.env.RUNGLAB_SIGNING_PRIVATE_KEY?.trim();
  if (envPem && !flags.key) {
    return crypto.createPrivateKey(envPem.replace(/\\n/g, '\n'));
  }

  const keyPath =
    typeof flags.key === 'string'
      ? path.resolve(flags.key)
      : DEFAULT_PRIVATE_KEY_PATH;

  if (!fs.existsSync(keyPath)) {
    console.error(
      `Private signing key not found at ${keyPath}.\nRun "npm run license:keygen" first, or pass --key <path/to/private.pem>.`
    );
    process.exit(1);
  }

  const pem = fs.readFileSync(keyPath, 'utf8');
  return crypto.createPrivateKey(pem);
}

function runSign(flags: Record<string, string | boolean>) {
  const privateKey = loadPrivateKey(flags);
  const prefixRaw =
    typeof flags.prefix === 'string' ? flags.prefix.trim().toUpperCase() : 'RLPREM1';
  const prefix = prefixRaw === 'RUNGLAB1' ? 'RUNGLAB1' : 'RLPREM1';

  const licenseId =
    typeof flags['license-id'] === 'string' && flags['license-id'].trim()
      ? flags['license-id'].trim()
      : generateLicenseId();

  const email =
    typeof flags.email === 'string' && flags.email.trim()
      ? flags.email.trim()
      : undefined;

  let expiresAt: string | null = null;
  if (typeof flags.expires === 'string' && flags.expires.trim()) {
    const parsed = Date.parse(flags.expires.trim());
    if (Number.isNaN(parsed)) {
      console.error(`Invalid --expires ISO date: ${flags.expires}`);
      process.exit(1);
    }
    expiresAt = new Date(parsed).toISOString();
  } else if (typeof flags.days === 'string' && flags.days.trim()) {
    const days = Number(flags.days);
    if (!Number.isFinite(days) || days <= 0) {
      console.error(`Invalid --days value: ${flags.days}`);
      process.exit(1);
    }
    expiresAt = new Date(Date.now() + days * 86_400_000).toISOString();
  }

  const payload: Record<string, unknown> = {
    product: 'runglab-premium',
    licenseId,
    issuedAt: new Date().toISOString(),
  };
  if (email) payload.email = email;
  if (expiresAt) payload.expiresAt = expiresAt;

  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signingInput = Buffer.from(`${prefix}.${payloadB64}`, 'utf8');
  const signature = crypto.sign(
    'sha256',
    signingInput,
    { key: privateKey, dsaEncoding: 'ieee-p1363' }
  );
  const sigB64 = signature.toString('base64url');
  const token = `${prefix}.${payloadB64}.${sigB64}`;

  if (flags.json) {
    console.log(JSON.stringify({ token, payload }, null, 2));
    return;
  }

  console.log('Signed RungLab Premium Offline License Token:');
  console.log('');
  console.log(token);
  console.log('');
  console.log('Payload Metadata:');
  console.log(JSON.stringify(payload, null, 2));
}

function runVerify(flags: Record<string, string | boolean>) {
  const token = typeof flags.token === 'string' ? flags.token.trim() : '';
  if (!token) {
    console.error('Pass --token <RLPREM1... or RUNGLAB1...>');
    process.exit(1);
  }

  let pubB64 =
    typeof flags.pub === 'string'
      ? flags.pub.trim()
      : process.env.RUNGLAB_OFFLINE_PUBLIC_KEY?.trim() || '';

  if (!pubB64) {
    const pubFile =
      typeof flags['pub-file'] === 'string'
        ? path.resolve(flags['pub-file'])
        : DEFAULT_PUBLIC_B64_PATH;
    if (fs.existsSync(pubFile)) {
      pubB64 = fs.readFileSync(pubFile, 'utf8').trim();
    }
  }

  if (!pubB64) {
    console.error(
      'No public key supplied. Pass --pub <base64-spki>, --pub-file <path>, or set RUNGLAB_OFFLINE_PUBLIC_KEY.'
    );
    process.exit(1);
  }

  const parts = token.split('.');
  if (
    parts.length !== 3 ||
    (parts[0] !== 'RLPREM1' && parts[0] !== 'RUNGLAB1') ||
    !parts[1] ||
    !parts[2]
  ) {
    console.error('Invalid offline token format.');
    process.exit(1);
  }

  const publicKey = crypto.createPublicKey({
    key: Buffer.from(pubB64, 'base64'),
    format: 'der',
    type: 'spki',
  });

  const signingInput = Buffer.from(`${parts[0]}.${parts[1]}`, 'utf8');
  const sigBuf = Buffer.from(parts[2], 'base64url');
  const ok =
    sigBuf.length === 64
      ? crypto.verify(
          'sha256',
          signingInput,
          { key: publicKey, dsaEncoding: 'ieee-p1363' },
          sigBuf
        )
      : crypto.verify('sha256', signingInput, publicKey, sigBuf);

  if (!ok) {
    console.error('INVALID: Cryptographic signature verification failed.');
    process.exit(1);
  }

  const payload = JSON.parse(
    Buffer.from(parts[1], 'base64url').toString('utf8')
  ) as Record<string, unknown>;
  console.log('VALID offline license token:');
  console.log(JSON.stringify(payload, null, 2));
}

function printHelp() {
  console.log(`RungLab Offline License Token CLI

Commands:
  keygen   Generate an ECDSA P-256 signing keypair into .runglab-keys/
  sign     Create a signed RLPREM1 (or RUNGLAB1) offline license token
  verify   Verify an offline license token against an SPKI public key

Examples:
  npx tsx scripts/generate-offline-token.ts keygen
  npx tsx scripts/generate-offline-token.ts sign --email buyer@plant.com --days 365
  npx tsx scripts/generate-offline-token.ts verify --token RLPREM1....
`);
}

const { command, flags } = parseArgs(process.argv.slice(2));
if (flags.help || command === 'help') {
  printHelp();
} else if (command === 'keygen') {
  runKeygen(flags);
} else if (command === 'sign') {
  runSign(flags);
} else if (command === 'verify') {
  runVerify(flags);
} else {
  printHelp();
  process.exit(1);
}
