import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const root=new URL('.',import.meta.url);
const code=fs.readFileSync(new URL('app.js',root),'utf8').replace(/\ndocument\.addEventListener\('DOMContentLoaded',start\);\s*$/,'\n');
const context=vm.createContext({
  Response,DecompressionStream,Blob,TextDecoder,Uint8Array,console,Date,Number,String,Math,Map,Set,Object,Array,JSON,
  fetch:async path=>new Response(fs.readFileSync(new URL(path,root)),{status:200}),
});
vm.runInContext(code,context);
const seed=await vm.runInContext('fetchSeed()',context);
assert.equal(seed.private,true);
assert.equal(seed.version,9);
assert.equal(seed.transactions.length,25933);
assert.equal(seed.statements.length,39);
assert(seed.tax_evidence.thread_pnc_reconciled);
console.log('Protected compressed seed loads automatically with all years, statements, and tax evidence.');
