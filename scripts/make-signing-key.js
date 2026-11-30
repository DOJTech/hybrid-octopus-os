'use strict';
// Creates the Ed25519 key used to sign ledger checkpoints.
// Run:  node scripts/make-signing-key.js
// Put the PRIVATE line in Netlify as HOS_SIGNING_KEY. Never put it in GitHub, never share it.
// The PUBLIC line is safe to share; auditors use it to check checkpoints.
const crypto = require('crypto');
const k = crypto.generateKeyPairSync('ed25519');
console.log('HOS_SIGNING_KEY (private, keep secret):');
console.log(k.privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64'));
console.log('\nPublic key (safe to share):');
console.log(k.publicKey.export({ type: 'spki', format: 'der' }).toString('base64'));
