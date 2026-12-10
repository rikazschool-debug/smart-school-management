import { readFileSync, lstatSync } from 'node:fs';
import { isConnectionTestBackend } from '../../src/lib/connection-test-policy.ts';
import { databaseRpc, validateDatabaseTarget } from './database.mjs';
const allowed = new Set(['_bank_notify_lookup','_bank_notify_reject','_bank_notify_ingest','_bank_sync_tick','_bank_sync_claim','_bank_sync_runtime','_bank_sync_commit','_bank_sync_fail']);
/** @param {string} path */
export function readCredential(path) {
 const s = lstatSync(path);
 if (!s.isFile() || (s.mode & 0o077) !== 0) throw new Error('credential_permissions_refused');
 return readFileSync(path,'utf8').trim();
}
/** @returns {{url:string,key:string,database:string,databaseCa?:string,stopFile?:string,environment:'test',enabled:boolean,isolated:boolean}} */
export function configuration(env = process.env) {
 if (env.BANK_ENVIRONMENT !== 'test') throw new Error('production_disabled');
 const url = new URL(env.SUPABASE_URL ?? '');
 const isolated = env.BANK_ISOLATED === '1' && url.protocol === 'http:' && ['127.0.0.1','localhost','[::1]'].includes(url.hostname);
 if (!isolated && !isConnectionTestBackend(url.origin)) throw new Error('backend_refused');
 if (url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw new Error('backend_refused');
 const dir = env.CREDENTIALS_DIRECTORY;
 if (!dir) throw new Error('credentials_required');
 const database=isolated?'':validateDatabaseTarget(readCredential(`${dir}/bank-database`));
 const databaseCa=isolated?undefined:readCredential(`${dir}/bank-database-ca`);
 const stopFile=env.BANK_STOP_FILE??'/etc/rikaz-bank/STOP';
 if(!/^\/etc\/rikaz-bank(?:-test)?\/STOP$/.test(stopFile))throw new Error('stop_file_refused');
 return { url: url.origin, key: isolated?readCredential(`${dir}/supabase-key`):'', database, databaseCa, stopFile, environment: 'test', enabled: env.BANK_ENABLED === '1', isolated };
}
/** @param {ReturnType<typeof configuration>} config @returns {import('../../src/lib/banking/sync.server').SyncRpc} */
export function rpcClient(config) {
 if(!config.isolated)return databaseRpc(config.database,config.databaseCa);
 return async (name,args) => {
  if (!allowed.has(name)) throw new Error('rpc_refused');
  const headers = new Headers({ apikey: config.key, 'Content-Type':'application/json' });
  if (!config.key.startsWith('sb_')) headers.set('Authorization', `Bearer ${config.key}`);
  const r = await fetch(`${config.url}/rest/v1/rpc/${name}`, {method:'POST',headers,body:JSON.stringify(args),redirect:'error',signal:AbortSignal.timeout(20000)});
  const body = await r.json();
  if (!r.ok) { const code = typeof body?.message === 'string' ? /bank_(?:sync|notify):[a-z_]+/.exec(body.message)?.[0] : null; throw new Error(code ?? 'storage_unavailable'); }
  return body;
 };
}
