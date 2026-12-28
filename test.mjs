import worker from './docs/_worker.js'
import {DatabaseSync} from 'node:sqlite'
import assert from 'node:assert/strict'
const db=new DatabaseSync(':memory:')
const DB={
  prepare(q){
    const s=db.prepare(q)
    return {bind(...args){return {
      first:()=>s.get(...args),run:()=>({meta:s.run(...args)})
    }},first:()=>s.get(),run:()=>s.run(),all:()=>({results:s.all()})}
  },
  batch:items=>items.map(x=>x.run())
}
Date.now=()=>Date.parse('2027-01-04T15:00:00Z')
const origin='https://localhost'
let cookie=''
export function handle(req){
  return worker.fetch(req,{DB,ACCESS_CODE:'sample-only'})
}
async function call(path,data,status=200){
  const res=await handle(new Request(origin+'/api/'+path,{headers:{cookie,origin,'Content-Type':'application/json'},method:data?'POST':'GET',body:data?JSON.stringify(data):undefined}))
  const value=await res.json()
  assert.equal(res.status,status,path+JSON.stringify(value.error))
  if(res.headers.has('set-cookie')) cookie=res.headers.get('set-cookie').split(';')[0]
  return value
}
assert.equal((await call('dashboard')).all.total,0)
await call('manage',null,401)
await call('case',{},401)
await call('login',{code:'wrong'},403)
await call('login',{code:'sample-only'})
const row={number:'TEST-001',age:'Adult',staff:1,accession:'2026-12-28',receipt:'',flow:'',signout:''}
await call('case',{...row,accession:'2026-12-27'},400)
await call('case',row)
await call('case',row,409)
assert.equal((await call('dashboard')).all.overdue,1)
const updated={...(await call('manage')).rows[0],signout:'2027-01-04'}
await call('case',updated)
await call('case',updated,409)
const report=await (await handle(new Request(origin+'/api/dashboard'))).json()
assert.equal(report.groups[0].signoutMedian,4)
assert(!/TEST-001|2026-12-28/.test(JSON.stringify(report)))
await call('staff',{id:1,name:'Example',active:false})
await call('staff',{id:2,name:'Other',active:false},400)
await call('staff',{id:1,name:'Pathologist 1',active:true})
await call('targets',{receipt:1,flow:2,signout:4,outlier:7})
assert.equal((await call('dashboard')).groups[0].signoutPct,100)
await call('logout',{})
await call('manage',null,401)
console.log('API checks passed')
const preview='https://case-management-d1.bone-marrow-dashboard.pages.dev/api/'
const unbound=url=>worker.fetch(new Request(url),{})
assert.deepEqual(await (await unbound(preview+'manage')).json(),{preview:true})
assert.equal((await unbound('https://bone-marrow-dashboard.pages.dev/api/dashboard')).status,503)
const demo=await (await unbound(preview+'dashboard?from=2026-12-30')).json()
assert.equal(demo.preview,true)
assert.equal(demo.all.total,6)
assert(!('rows' in demo))
assert.equal(demo.pending.length,4)
await call('login',{code:'sample-only'})
await call('case',{...row,number:'TEST-002'})
assert.equal((await call('dashboard')).pending[0].caseNumber,'TEST-002')
await call('logout',{})
const locked=await call('dashboard')
assert(!locked.pending && !JSON.stringify(locked).includes('TEST-002'))
