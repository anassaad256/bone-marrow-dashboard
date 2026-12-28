const previewSchema=["CREATE TABLE IF NOT EXISTS staff(id INTEGER PRIMARY KEY, name TEXT UNIQUE COLLATE NOCASE, active INTEGER DEFAULT 1, v INTEGER DEFAULT 1);", "INSERT OR IGNORE INTO staff(id,name) VALUES (1,'Pathologist 1'),(2,'Dr. Schultz');", "CREATE TABLE IF NOT EXISTS cases(id INTEGER PRIMARY KEY, number TEXT UNIQUE COLLATE NOCASE, age TEXT, accession TEXT NOT NULL, receipt TEXT, flow TEXT, signout TEXT, staff INTEGER REFERENCES staff(id), v INTEGER DEFAULT 1);", "CREATE TABLE IF NOT EXISTS targets(id INTEGER PRIMARY KEY, receipt INTEGER, flow INTEGER, signout INTEGER, v INTEGER DEFAULT 1);", "INSERT OR IGNORE INTO targets VALUES(1,1,2,3,1);", "CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, expires INTEGER);", "CREATE TABLE IF NOT EXISTS attempts(ip TEXT PRIMARY KEY, untilTime INTEGER, tries INTEGER);", "CREATE TABLE IF NOT EXISTS types(prefix TEXT PRIMARY KEY COLLATE NOCASE, age TEXT NOT NULL);", "INSERT OR IGNORE INTO types VALUES ('BKI','Adult'),('SC','Pediatric'),('BH','Adult'),('BD','Adult'),('BV','Adult'),('BG','Adult');", "CREATE TABLE IF NOT EXISTS marrow_schema_v2(id INTEGER PRIMARY KEY)"];
const fields=['number','age','accession','receipt','flow','signout','staff']
const dates=fields.slice(2,6)
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Detroit'}).format(new Date())
function check(r){
 if(typeof r.number!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._ /-]{0,39}$/.test(r.number.trim())) return ['number','Enter a case number using letters, digits, spaces, dots, /, _ or hyphens.']
 if(!['Adult','Pediatric'].includes(r.age))return ['age','Choose Adult or Pediatric.']
 if(!r.accession)return ['accession','Accession date required.']
 let prev='',max=today()
 for(const k of dates){
  const d=r[k]
  if(d==='')continue
  if(typeof d!=='string'||!/^\d{4}-\d\d-\d\d$/.test(d)||isNaN(Date.parse(d))||new Date(d).toISOString().slice(0,10)!==d)return [k,'Enter a valid date.']
  if(d>max)return [k,'Future dates are unavailable.']
  if(d<prev)return [k,'Check date order. Use accession, receipt, flow, then sign-out.']
  prev=d
 }
 if(r.staff!=null&&(!Number.isInteger(r.staff)||r.staff<=0))return ['staff','Choose a valid pathologist or leave unassigned.']
}
function coding(r,types){
 const m=r.number.match(/^([A-Z]{1,10})(\d{2})-([1-9]\d{0,8})$/)
 if(!m)return ['number','Use prefix, two-digit year and sequence, for example BKI26-1.']
 const type=types.find(t=>t.prefix===m[1])
 if(!type)return ['number','Add this prefix under Case types first.']
 if(r.age!==type.age)return ['age','This prefix requires '+type.age+'.']
 if(m[2]!==r.accession.slice(2,4))return ['number','Year must match accession.']
}
function reply(data,status=200,headers={}){
 return Response.json(data,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',...headers}})
}
const fail=(error,status=400)=>reply({error},status)
export default {async fetch(req,env){
 const url=new URL(req.url), route=url.pathname.slice(5)
 if(!url.pathname.startsWith('/api/'))return env.ASSETS.fetch(req)
 const local=['localhost','127.0.0.1'].includes(url.hostname)
 if(!local){
  const isPreview=url.hostname.endsWith('.bone-marrow-dashboard.pages.dev')
  const db=isPreview?env.MARROW_PREVIEW:env.MARROW_DB
  const code=isPreview?env.MARROW_PREVIEW_CODE:env.MARROW_ACCESS_CODE
  if(!db||!code)return fail('Database or access code not configured.',503)
  try{
   if(!await db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='marrow_schema_v2'").first()){
    const existing=await db.prepare("PRAGMA table_info(cases)").all()
    if(existing.results.some(c=>c.name==='staff'&&c.notnull))return fail('Database requires a schema migration before use.',503)
    await db.batch(previewSchema.map(q=>db.prepare(q)))
   }
   env={DB:db,ACCESS_CODE:code}
  }catch{return fail('Database initialization failed.',503)}
 }
 const sql=(q,...args)=>args.length?env.DB.prepare(q).bind(...args):env.DB.prepare(q)
 const now=Date.now(), token=req.headers.get('Cookie')?.match(/(?:^|; *)bm_session=([a-f0-9-]{36})(?:;|$)/)?.[1]||''
 try{
  const post=req.method==='POST'
  if(post&&(req.headers.get('Origin')!==url.origin||req.headers.get('Content-Type')!=='application/json'))return fail('Invalid request',403)
  const r=post?await req.json():{}
  if(post&&route==='login'){
   const ip=req.headers.get('CF-Connecting-IP')||'local'
   const a=await sql('INSERT INTO attempts VALUES(?,?,1) ON CONFLICT(ip) DO UPDATE SET tries=CASE WHEN untilTime<? THEN 1 ELSE tries+1 END,untilTime=CASE WHEN untilTime<? THEN excluded.untilTime ELSE untilTime END RETURNING tries',ip,now+60000,now,now).first()
   if(a.tries>8)return fail('Try again in a minute.',429)
   if(!env.ACCESS_CODE||r.code!==env.ACCESS_CODE)return fail('Incorrect access code.',401)
   const sid=crypto.randomUUID()
   await env.DB.batch([sql('DELETE FROM sessions WHERE expires<=?',now),sql('DELETE FROM attempts WHERE ip=? OR untilTime<?',ip,now),sql('INSERT INTO sessions VALUES(?,?)',sid,now+7*86400000)])
   return reply({},200,{'Set-Cookie':'bm_session='+sid+'; HttpOnly; Secure; SameSite=Strict; Path=/'})
  }
  const pub=route==='dashboard'&&req.method==='GET'
  if(!pub&&(!token||!await sql('SELECT 1 FROM sessions WHERE token=? AND expires>?',token,now).first()))return fail('Unlock to continue.',401)
  if(pub||route==='state'&&!post){
   const [staff,targets,types,cases]=await env.DB.batch([sql('SELECT * FROM staff ORDER BY id'),sql('SELECT * FROM targets'),sql('SELECT * FROM types ORDER BY rowid'),sql(pub?"SELECT CASE WHEN signout='' THEN number ELSE '' END AS number,age,accession,receipt,flow,signout,staff FROM cases ORDER BY id":"SELECT * FROM cases ORDER BY id DESC")])
   return reply({types:types.results,staff:staff.results,targets:targets.results[0],cases:cases.results})
  }
  if(!post)return fail('Unknown request.')
  let op
  if(route==='logout'){
   await sql('DELETE FROM sessions WHERE token=?',token).run()
   return reply({},200,{'Set-Cookie':'bm_session=; Max-Age=0; HttpOnly; Secure; SameSite=Strict; Path=/'})
  }
  if(route==='type'){
   if(typeof r.prefix!=='string'||!/^[A-Z]{1,10}$/.test(r.prefix)||!['Adult','Pediatric'].includes(r.age))return fail('Enter a letter prefix and choose an age group.')
   op=sql('INSERT INTO types VALUES(?,?) RETURNING *',r.prefix,r.age)
  }
  if(route==='case'){
   if(r.staff===null||r.staff===undefined||r.staff==='')r.staff=null
   const err=check(r)
   if(err)return fail(err[1])
   r.number=r.number.trim().toUpperCase()
   const issue=coding(r,(await sql('SELECT * FROM types').all()).results)
   if(issue)return fail(issue[1])
   const values=fields.map(k=>r[k])
   op=r.id?sql('UPDATE cases SET number=?,age=?,accession=?,receipt=?,flow=?,signout=?,staff=?,v=v+1 WHERE id=? AND v=? AND (? IS NULL OR staff=? OR EXISTS(SELECT 1 FROM staff WHERE id=? AND active=1)) RETURNING *',...values,r.id,r.v,r.staff,r.staff,r.staff):sql('INSERT INTO cases(number,age,accession,receipt,flow,signout,staff) SELECT ?,?,?,?,?,?,? WHERE ? IS NULL OR EXISTS(SELECT 1 FROM staff WHERE id=? AND active=1) RETURNING *',...values,r.staff,r.staff)
  }
  if(route==='staff'){
   const name=String(r.name||'').trim()
   if(!/^[\p{L}\p{N}. '’_-]{1,60}$/u.test(name)||name.toLowerCase()==='all'||![0,1].includes(r.active))return fail('Check the pathologist name.')
   op=r.id?sql('UPDATE staff SET name=?,active=?,v=v+1 WHERE id=? AND v=? AND (?=1 OR EXISTS(SELECT 1 FROM staff WHERE active=1 AND id<>?)) RETURNING *',name,r.active,r.id,r.v,r.active,r.id):sql('INSERT INTO staff(name) VALUES(?) RETURNING *',name)
  }
  if(route==='targets'){
   const v=[r.receipt,r.flow,r.signout]
   if(!v.every(n=>Number.isInteger(n)&&n>=0&&n<=365))return fail('Enter whole business days from 0 to 365.')
   op=sql('UPDATE targets SET receipt=?,flow=?,signout=?,v=v+1 WHERE id=1 AND v=? RETURNING *',...v,r.v)
  }
  if(!op)return fail('Unknown request.')
  const result=await op.first()
  return result?reply(result):fail('Record changed or pathologist unavailable. Reload before retrying. Keep one pathologist active.',409)
 }catch(e){
  if(/UNIQUE constraint/i.test(e.message))return fail('That case number, prefix or name already exists.',409)
  return fail('Database unavailable. Check the connection and retry.',503)
 }
}}
