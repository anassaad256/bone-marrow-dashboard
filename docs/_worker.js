const schema = [
  'CREATE TABLE IF NOT EXISTS staff(id INTEGER PRIMARY KEY,name TEXT UNIQUE COLLATE NOCASE,active INTEGER DEFAULT 1)',
  "INSERT OR IGNORE INTO staff(id,name) VALUES(1,'Pathologist 1'),(2,'Dr. Schultz')",
  'CREATE TABLE IF NOT EXISTS cases(id INTEGER PRIMARY KEY,number TEXT UNIQUE COLLATE NOCASE,age TEXT,staff INTEGER REFERENCES staff(id),accession TEXT,receipt TEXT,flow TEXT,signout TEXT,version INTEGER DEFAULT 1)',
  'CREATE TABLE IF NOT EXISTS targets(id INTEGER PRIMARY KEY,receipt INTEGER,flow INTEGER,signout INTEGER,outlier INTEGER)',
  'INSERT OR IGNORE INTO targets VALUES(1,1,2,3,7)',
  'CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,expires INTEGER)',
  'CREATE TABLE IF NOT EXISTS attempts(ip TEXT PRIMARY KEY,n INTEGER,expires INTEGER)'
]
const holidays = new Set('2026-12-25 2027-01-01 2027-05-31 2027-07-05 2027-09-06 2027-11-25 2027-12-24 2028-01-01 2028-05-29 2028-07-04 2028-09-04 2028-11-23 2028-12-25'.split(' '))
const day = 86400000
function days(start,end){
  let count=0
  for(let t=Date.parse(start)+day;t<=Date.parse(end);t+=day){
    const d=new Date(t)
    if(d.getUTCDay()%6 && !holidays.has(d.toISOString().slice(0,10))) count++
  }
  return count
}
function summary(rows,targets){
  const done=rows.filter(r=>r.signout)
  const result={total:rows.length,done:done.length,pending:rows.length-done.length,
    overdue:rows.filter(r=>!r.signout && r.elapsed>targets.signout).length,
    outliers:done.filter(r=>r.elapsed>targets.outlier).length}
  for(const key of ['receipt','flow','signout']){
    const values=done.filter(r=>r[key]).map(r=>r[key+'Days']).sort((a,b)=>a-b)
    const n=values.length
    const k=(n-1)*90/100, f=Math.floor(k)
    result[key]={n,median:n?(values[Math.floor((n-1)/2)]+values[Math.floor(n/2)])/2:null,
      p90:n?Math.round(10*(values[f]+(values[Math.ceil(k)]-values[f])*(k-f)))/10:null,
      pct:n?Math.round(values.filter(x=>x<=targets[key]).length/n*100*10)/10:null}
  }
  return result
}
const json=(data,status=200,headers={})=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store',...headers}})
const error=(message,status=400)=>json({error:message},status)
function dashboard(rows,staff,targets,today,q,preview,details=preview){
    const selected=rows.filter(r=>(!q.get('staff')||String(r.staff)===q.get('staff')) &&
      r.accession>=(q.get('from')||'') && r.accession<=(q.get('to')||today))
    for(const r of selected){
      for(const k of ['receipt','flow','signout']) if(r[k]) r[k+'Days']=days(r.accession,r[k])
      r.elapsed=r.signout? r.signoutDays:days(r.accession,today)
    }
    const stats=list=>summary(list,targets)
    const pending=details?selected.filter(r=>!r.signout).sort((a,b)=>b.elapsed-a.elapsed):undefined
    const numbers=age=>details?selected.filter(r=>r.age===age&&r.signout&&r.elapsed>targets.outlier).map(r=>r.number):undefined
    return json({pending,preview,today,targets,staff,all:stats(selected),
      groups:['Adult','Pediatric'].map(name=>({name,numbers:numbers(name),...stats(selected.filter(r=>r.age===name))})),
      people:staff.map(p=>({name:p.name,...stats(selected.filter(r=>r.staff===p.id))})),
      months:[...new Set(selected.map(r=>r.accession.slice(0,7)))].sort().map(name=>({name,...stats(selected.filter(r=>r.accession.startsWith(name)))}))})
}

// No persistence or private endpoints on an unbound preview.
function sample(today,q){
  const staff=[{id:1,name:'Pathologist 1',active:1},{id:2,name:'Dr. Schultz',active:1}]
  const targets={receipt:1,flow:2,signout:3,outlier:7}
  const date=n=>new Date(Date.parse(today)-n*day).toISOString().slice(0,10)
  const rows=Array.from({length:120},(_,i)=>({
    number:'DEMO-'+(100+i),staff:1+i%2,age:i%5?'Adult':'Pediatric',accession:date(i),
    receipt:i?date(i-1):'',flow:i>=2?date(i-2):'',
    signout:i<4||i===8?'':date(i-(i>10 && i%17===0?11:2+i%4))
  }))
  return dashboard(rows,staff,targets,today,q,true)
}
let ready
async function api(req,{DB,ACCESS_CODE},url){
  const now=Date.now()
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Detroit'}).format(now)
  if(!DB){
    if(url.hostname.endsWith('.bone-marrow-dashboard.pages.dev') &&
       url.pathname==='/api/dashboard' && req.method==='GET') return sample(today,url.searchParams)
    return error('Case data unavailable. The Cloudflare database is not connected.',503)
  }
  const sql=(q,...args)=>DB.prepare(q).bind(...args)
  if(!ready){
    for(const q of schema) await DB.prepare(q).run()
    ready=true
  }
  const path=url.pathname
  const post=req.method==='POST'
  if(!post && req.method!=='GET') return error('Unsupported method',405)
  if(post && (req.headers.get('Origin')!==url.origin || req.headers.get('Content-Type')!=='application/json')) return error('Invalid request',403)
  const data=post?await req.json().catch(()=>null):{}
  if(!data || typeof data!=='object') return error('Invalid form')
  const token=req.headers.get('Cookie')?.match(/(?:^|; *)__Host-bm=([a-f0-9-]+)/)?.[1] || ''
  const cookie=value=>({'Set-Cookie':'__Host-bm='+value+'; Secure; HttpOnly; SameSite=Strict; Path=/'})
  const publicView=path==='/api/dashboard' && !post
  if(!publicView){
    if(!ACCESS_CODE) return error('Entry code setup pending.',503)
    if(post && path==='/api/login'){
      const ip=req.headers.get('CF-Connecting-IP') || 'local'
      await DB.batch(['sessions','attempts'].map(t=>sql('DELETE FROM '+t+' WHERE expires<=?',now)))
      const attempt=await sql('INSERT INTO attempts VALUES(?,1,?) ON CONFLICT(ip) DO UPDATE SET n=n+1 RETURNING n',ip,now+900000).first()
      if(attempt.n>5) return error('Too many attempts. Try again in 15 minutes.',429)
      if(data.code!==ACCESS_CODE) return error('Incorrect code.',403)
      const id=crypto.randomUUID()
      await DB.batch([sql('DELETE FROM attempts WHERE ip=?',ip),sql('INSERT INTO sessions VALUES(?,?)',id,now+43200000)])
      return json({},200,cookie(id))
    }
    if(!token || !await sql('SELECT 1 FROM sessions WHERE token=? AND expires>?',token,now).first()) return error('Enter the shared code.',401)
    if(post && path==='/api/logout'){
      await sql('DELETE FROM sessions WHERE token=?',token).run()
      return json({},200,cookie('; Max-Age=0'))
    }
  }
  const staff=(await DB.prepare('SELECT * FROM staff ORDER BY id').all()).results
  const targets=await DB.prepare('SELECT * FROM targets').first()
  if(!post && (publicView || path==='/api/manage')){
    const q=url.searchParams
    const unlocked=!!(ACCESS_CODE && token && await sql('SELECT 1 FROM sessions WHERE token=? AND expires>?',token,now).first())
    const rows=(await DB.prepare(publicView && !unlocked?
      'SELECT age,staff,accession,receipt,flow,signout FROM cases':
      'SELECT * FROM cases ORDER BY accession DESC,id DESC').all()).results
    if(!publicView) return json({staff,targets,rows,today})
    return dashboard(rows,staff,targets,today,q,false,unlocked)
  }
  if(!post) return error('Unknown endpoint',404)
  if(path==='/api/staff'){
    const name=String(data.name||'').trim()
    if(!name || name.length>60) return error('Enter a name.')
    if(data.id){
      const result=await sql('UPDATE staff SET name=?,active=? WHERE id=? AND (? OR EXISTS(SELECT 1 FROM staff WHERE active AND id<>?))',name,+!!data.active,data.id,+!!data.active,data.id).run()
      if(!result.meta.changes) return error('Keep at least one active pathologist.')
    }else await sql('INSERT INTO staff(name) VALUES(?)',name).run()
  }else if(path==='/api/targets'){
    const args=['receipt','flow','signout','outlier'].map(k=>Number(data[k]))
    if(args.some(x=>!Number.isInteger(x)||x<0||x>365)||args[3]<args[2]) return error('Check targets. Outlier threshold must be at least the sign-out target.')
    await sql('UPDATE targets SET receipt=?,flow=?,signout=?,outlier=?',...args).run()
  }else if(path==='/api/case'){
    const {id,age,accession,receipt,flow,signout,version}=data
    const number=String(data.number||'').trim().toUpperCase()
    const person=Number(data.staff)
    if(!/^[A-Z0-9][A-Z0-9 ./_-]{0,39}$/.test(number)||!['Adult','Pediatric'].includes(age)) return error('Check case number and age category.')
    if(!staff.some(p=>p.id===person&&p.active) && !(id && await sql('SELECT 1 FROM cases WHERE id=? AND staff=?',id,person).first())) return error('Choose an active pathologist.')
    if(!accession || [accession,receipt,flow,signout].some(d=>d!=='' && (typeof d!=='string'||!/^\d{4}-\d\d-\d\d$/.test(d)||!Number.isFinite(Date.parse(d))||new Date(d).toISOString().slice(0,10)!==d||d<'2026-12-28'||d<accession||d>today))) return error('Check dates. Use Dec 28, 2026 or later. Milestones must fall between accession and today.')
    const args=[number,age,person,accession,receipt,flow,signout]
    if(id){
      const result=await sql('UPDATE cases SET number=?,age=?,staff=?,accession=?,receipt=?,flow=?,signout=?,version=version+1 WHERE id=? AND version=?',...args,id,version).run()
      if(!result.meta.changes) return error('This case changed. Refresh before editing.',409)
    }else await sql('INSERT INTO cases(number,age,staff,accession,receipt,flow,signout) VALUES(?,?,?,?,?,?,?)',...args).run()
  }else return error('Unknown endpoint',404)
  return json({saved:true})
}
export default {
  async fetch(req,env){
    const url=new URL(req.url)
    if(!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req)
    try{return await api(req,env,url)}
    catch(e){
      return /UNIQUE constraint/.test(e.message)?error('That number or name already exists.',409):error('Database request failed. Refresh and check before retrying.',500)
    }
  }
}
