// Makes the first-sign-in password hash for src/lib/admin-default.ts.
// Run on your own computer:  npm run cms:setup        (everything)
//                            npm run cms:setup -- --secret   (only a new session secret)
// The password is typed hidden and never written to disk or shell history.
// It is the FIRST-sign-in password: the studio then requires a new one.
// Run this again and redeploy to reset a forgotten password.
import { randomBytes, scrypt as scryptCb } from 'node:crypto';
import { promisify } from 'node:util';
import readline from 'node:readline';

const scrypt = promisify(scryptCb);

function ask(question, hidden = false) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) rl._writeToOutput = (s) => { if (s.includes(question)) rl.output.write(s); };
    rl.question(question, (a) => { rl.close(); if (hidden) process.stdout.write('\n'); resolve(a); });
  });
}

const base32 = (buf) => {
  const a = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = ''; for (const b of buf) bits += b.toString(2).padStart(8, '0');
  let out = ''; for (let i = 0; i + 5 <= bits.length; i += 5) out += a[parseInt(bits.slice(i, i + 5), 2)];
  return out;
};

if (process.argv.includes('--secret')) { console.log(`CMS_SESSION_SECRET=${randomBytes(48).toString('base64url')}`); process.exit(0); }
const username = (await ask('Studio username (e.g. Admin): ')).trim();
let pw = await ask('First-sign-in password (min 10 characters): ', true);
while (pw.length < 10) pw = await ask('Too short. At least 10 characters: ', true);
const again = await ask('Type it again: ', true);
if (again !== pw) { console.error('Passwords do not match.'); process.exit(1); }
const want2fa = (await ask('Also set up authenticator-app codes (optional, needs one Netlify setting)? [y/N] ')).trim().toLowerCase() === 'y';

const N = 2 ** 15, r = 8, p = 1;
const salt = randomBytes(16);
const hash = await scrypt(pw, salt, 64, { N, r, p, maxmem: 128 * N * r * 2 });

const hashValue = `scrypt$${N}$${r}$${p}$${salt.toString('base64')}$${hash.toString('base64')}`;
console.log('\nPaste these into src/lib/admin-default.ts, then commit and push:\n');
console.log(`  username: '${username}',`);
console.log(`  passwordHash: '${hashValue}',`);
console.log('\n(Or, instead, set CMS_ADMIN_USERNAME and CMS_ADMIN_PASSWORD_HASH in Netlify.)');
if (want2fa) {
  const secret = base32(randomBytes(20));
  console.log('\nOptional authenticator codes: add this in Netlify > Environment variables (secret):');
  console.log(`  CMS_TOTP_SECRET=${secret}`);
  console.log('In your authenticator app, add an account with this setup key:');
  console.log(`  ${secret.match(/.{1,4}/g).join(' ')}`);
}
console.log('\nAfter the deploy, sign in with this password; the studio then asks for a new one.');
