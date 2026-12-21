// Re-encrypts the database with a new OCTO_DATA_KEY. Stop the app first and keep a backup.
// Usage: OCTO_OLD_KEY=old OCTO_NEW_KEY=new DB_PATH=/var/data/octopus.sqlite node rotate-key.js   (leave OCTO_OLD_KEY unset if the data was not encrypted)
const crypto=require('crypto'),{DatabaseSync}=require('node:sqlite'),path=require('path');
const DB=process.env.DB_PATH||path.join(__dirname,'data','octopus.sqlite'),k=v=>v?crypto.scryptSync(v,'octopus-os-v1',32):null,OLD=k(process.env.OCTO_OLD_KEY),NEW=k(process.env.OCTO_NEW_KEY);
if(!NEW){console.error('Set OCTO_NEW_KEY.');process.exit(1)}
const dec=t=>{const j=JSON.parse(t);if(!j.enc)return t;if(!OLD)throw Error('The data is encrypted: set OCTO_OLD_KEY.');const c=crypto.createDecipheriv('aes-256-gcm',OLD,Buffer.from(j.iv,'hex'));c.setAuthTag(Buffer.from(j.tag,'hex'));return c.update(Buffer.from(j.d,'hex'),null,'utf8')+c.final('utf8')};
const enc=t=>{const iv=crypto.randomBytes(12),c=crypto.createCipheriv('aes-256-gcm',NEW,iv),d=Buffer.concat([c.update(t,'utf8'),c.final()]);return JSON.stringify({enc:1,iv:iv.toString('hex'),tag:c.getAuthTag().toString('hex'),d:d.toString('hex')})};
const sql=new DatabaseSync(DB);sql.exec('BEGIN');
for(const[t,col,key]of[['cases','data','id'],['memory','data','id'],['members','data','id'],['idem','resp','k']])for(const r of sql.prepare(`SELECT ${key} AS k,${col} AS v FROM ${t}`).all())sql.prepare(`UPDATE ${t} SET ${col}=? WHERE ${key}=?`).run(enc(dec(r.v)),r.k);
sql.exec('DROP TRIGGER ledger_no_update');for(const r of sql.prepare('SELECT i,detail FROM ledger').all())sql.prepare('UPDATE ledger SET detail=? WHERE i=?').run(enc(dec(r.detail)),r.i);
sql.exec("CREATE TRIGGER ledger_no_update BEFORE UPDATE ON ledger BEGIN SELECT RAISE(ABORT,'ledger is append-only'); END;");sql.exec('COMMIT');console.log('Done. Start the app with OCTO_DATA_KEY set to the new key.');
