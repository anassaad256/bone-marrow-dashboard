const schema = [
  'CREATE TABLE IF NOT EXISTS staff(id INTEGER PRIMARY KEY,name TEXT UNIQUE COLLATE NOCASE,active INTEGER DEFAULT 1)',
  "INSERT OR IGNORE INTO staff(id,name) VALUES(1,'Pathologist 1'),(2,'Dr. Schultz')",
  'CREATE TABLE IF NOT EXISTS cases(id INTEGER PRIMARY KEY,number TEXT UNIQUE COLLATE NOCASE,age TEXT,staff INTEGER REFERENCES staff(id),accession TEXT,receipt TEXT,flow TEXT,signout TEXT,version INTEGER DEFAULT 1)',
  'CREATE TABLE IF NOT EXISTS targets(id INTEGER PRIMARY KEY,receipt INTEGER,flow INTEGER,signout INTEGER,outlier INTEGER)',
  'INSERT OR IGNORE INTO targets VALUES(1,1,2,3,7)',
  'CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,expires INTEGER)',
  'CREATE TABLE IF NOT EXISTS attempts(ip TEXT PRIMARY KEY,n INTEGER,expires INTEGER)'
]
const json=(data,status=200,headers={})=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store',...headers}})
const error=(message,status=400)=>json({error:message},status)
const day=86400000
// Original dashboard calculations from 1b87401. Run before stripping private data.
function dashboard(rows,staff,targets,today,q,preview,details=preview){
        const CONFIG = {
            // TAT Targets (business days)
            TARGET_RECEIPT: 1,      // Accession to Receipt
            TARGET_FLOW: 2,         // Accession to Flow Result
            TARGET_SIGNOUT: 3,      // Accession to Sign-out
            OUTLIER_THRESHOLD: 7,   // TAT Outlier threshold

            // Performance thresholds
            TARGET_MET_PCT: 90,
            NEAR_TARGET_PCT: 75,

            // Refresh interval (1 hour in ms)
            REFRESH_INTERVAL: 60 * 60 * 1000,

            // Holidays (no work days)
            HOLIDAYS: [
                // 2026
                '2026-01-01', '2026-05-25', '2026-07-03', '2026-09-07', '2026-11-26', '2026-12-25',
                // 2027
                '2027-01-01', '2027-05-31', '2027-07-05', '2027-09-06', '2027-11-25', '2027-12-24',
                // 2028
                '2028-01-01', '2028-05-29', '2028-07-04', '2028-09-04', '2028-11-23', '2028-12-25',
            ]
        };
        Object.assign(CONFIG,{TARGET_RECEIPT:targets.receipt,TARGET_FLOW:targets.flow,
            TARGET_SIGNOUT:targets.signout,OUTLIER_THRESHOLD:targets.outlier});
        const pathologists=staff.map(p=>p.name);
        const cases=[];
        const date=value=>value?new Date(value+'T00:00:00Z'):null;
        const endDate=q.get('to')||today; const asOf=date(today);
        for(const row of rows){
            if(q.get('staff') && String(row.staff)!==q.get('staff')) continue;
            if(row.accession<(q.get('from')||'')||row.accession>endDate) continue;
            const caseData={
                caseNumber:row.number, category:row.age, accessionDate:date(row.accession),
                receiptDate:date(row.receipt), flowResultDate:date(row.flow), signoutDate:date(row.signout),
                pathologist:staff.find(p=>p.id===row.staff).name
            };
            const today=asOf;
                if (caseData.receiptDate) {
                    caseData.daysToReceipt = calculateBusinessDays(caseData.accessionDate, caseData.receiptDate);
                    caseData.receiptLate = caseData.daysToReceipt > CONFIG.TARGET_RECEIPT;
                }

                if (caseData.flowResultDate) {
                    caseData.daysToFlow = calculateBusinessDays(caseData.accessionDate, caseData.flowResultDate);
                    caseData.flowLate = caseData.daysToFlow > CONFIG.TARGET_FLOW;
                }

                if (caseData.signoutDate) {
                    caseData.daysToSignout = calculateBusinessDays(caseData.accessionDate, caseData.signoutDate);
                    caseData.signoutLate = caseData.daysToSignout > CONFIG.TARGET_SIGNOUT;
                    caseData.isOutlier = caseData.daysToSignout > CONFIG.OUTLIER_THRESHOLD;
                    caseData.isPending = false;
                } else {
                    caseData.isPending = true;
                    caseData.daysPending = calculateBusinessDays(caseData.accessionDate, today);
                }

                cases.push(caseData);
            }
        function calculateBusinessDays(startDate, endDate) {
            if (!startDate || !endDate) return null;

            let count = 0;
            const current = new Date(startDate);
            current.setHours(0, 0, 0, 0);

            const end = new Date(endDate);
            end.setHours(0, 0, 0, 0);

            while (current < end) {
                current.setDate(current.getDate() + 1);
                if (isBusinessDay(current)) {
                    count++;
                }
            }

            return count;
        }

        function isBusinessDay(date) {
            const day = date.getDay();
            if (day === 0 || day === 6) return false;
            const dateStr = date.toISOString().split('T')[0];
            if (CONFIG.HOLIDAYS.includes(dateStr)) return false;
            return true;
        }
        // ============ METRICS CALCULATION ============
        function calculateMetrics(cases, category) {
            const filtered = cases.filter(c => c.category === category && !c.isPending);

            if (filtered.length === 0) {
                return {
                    volume: 0,
                    receiptMedian: 0, receiptPct: 0,
                    flowMedian: 0, flowPct: 0,
                    signoutMedian: 0, signoutP90: 0, signoutPct: 0,
                    outlierCount: 0, outlierCases: []
                };
            }

            const volume = filtered.length;

            const receiptValues = filtered.map(c => c.daysToReceipt).filter(v => v != null);
            const receiptMedian = median(receiptValues);
            const receiptOnTime = receiptValues.filter(v => v <= CONFIG.TARGET_RECEIPT).length;
            const receiptPct = receiptValues.length ? (receiptOnTime / receiptValues.length * 100) : 0;

            const flowValues = filtered.map(c => c.daysToFlow).filter(v => v != null);
            const flowMedian = median(flowValues);
            const flowOnTime = flowValues.filter(v => v <= CONFIG.TARGET_FLOW).length;
            const flowPct = flowValues.length ? (flowOnTime / flowValues.length * 100) : 0;

            const signoutValues = filtered.map(c => c.daysToSignout).filter(v => v != null);
            const signoutMedian = median(signoutValues);
            const signoutP90 = percentile(signoutValues, 90);
            const signoutOnTime = signoutValues.filter(v => v <= CONFIG.TARGET_SIGNOUT).length;
            const signoutPct = signoutValues.length ? (signoutOnTime / signoutValues.length * 100) : 0;

            const outlierCases = filtered.filter(c => c.isOutlier).map(c => c.caseNumber);

            return {
                volume,
                receiptMedian: round(receiptMedian, 1),
                receiptPct: round(receiptPct, 1),
                flowMedian: round(flowMedian, 1),
                flowPct: round(flowPct, 1),
                signoutMedian: round(signoutMedian, 1),
                signoutP90: round(signoutP90, 1),
                signoutPct: round(signoutPct, 1),
                outlierCount: outlierCases.length,
                outlierCases
            };
        }

        function calculatePathologistMetrics(cases) {
            return pathologists.map(name => {
                const pathCases = cases.filter(c => c.pathologist === name && !c.isPending);
                const pending = cases.filter(c => c.pathologist === name && c.isPending);

                return {
                    name,
                    completed: pathCases.length,
                    pending: pending.length,
                    medianTAT: median(pathCases.map(c => c.daysToSignout).filter(v => v != null)),
                    outlierCount: pathCases.filter(c => c.isOutlier).length
                };
            });
        }

        // ============ HELPER FUNCTIONS ============
        function median(arr) {
            if (!arr.length) return 0;
            const sorted = [...arr].sort((a, b) => a - b);
            const mid = Math.floor(sorted.length / 2);
            return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
        }

        function percentile(arr, p) {
            if (!arr.length) return 0;
            const sorted = [...arr].sort((a, b) => a - b);
            const k = (sorted.length - 1) * p / 100;
            const f = Math.floor(k);
            const c = Math.min(f + 1, sorted.length - 1);
            return sorted[f] + (sorted[c] - sorted[f]) * (k - f);
        }

        function round(num, decimals) {
            return Math.round(num * Math.pow(10, decimals)) / Math.pow(10, decimals);
        }
            const adultMetrics = calculateMetrics(cases, 'Adult');
            const pedsMetrics = calculateMetrics(cases, 'Pediatric');
            const pathMetrics = calculatePathologistMetrics(cases);
            const pendingCases = cases.filter(c => c.isPending).sort((a, b) => b.daysPending - a.daysPending);
        const groups=[adultMetrics,pedsMetrics];
        if(!details) for(const g of groups) g.outlierCases=[];
        return json({preview,today,targets,staff,groups,people:pathMetrics,
            all:{total:cases.length,pending:pendingCases.length,
                overdue:pendingCases.filter(c=>c.daysPending>CONFIG.TARGET_SIGNOUT).length},
            pending:details?pendingCases:undefined});
}
// No persistence or private endpoints on an unbound preview.
function sample(today,q){
  const staff=[{id:1,name:'Pathologist 1',active:1},{id:2,name:'Dr. Schultz',active:1}]
  const targets={receipt:1,flow:2,signout:3,outlier:7}
  const date=n=>new Date(Date.parse(today)-n*day).toISOString().slice(0,10)
  const rows=Array.from({length:120},(_,i)=>({
    id:i+1,number:'DEMO-'+(100+i),staff:1+i%2,age:i%5?'Adult':'Pediatric',accession:date(i),
    receipt:i?date(i-1):'',flow:i>=2?date(i-2):'',
    signout:i<4||i===8?'':date(i-(i>10 && i%17===0?11:2+i%4))
  }))
  if(!q) return {rows,staff,targets}
  return dashboard(rows,staff,targets,today,q,true)
}
let ready
async function api(req,{DB,ACCESS_CODE},url){
  const now=Date.now()
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Detroit'}).format(now)
  if(!DB){
    if(url.hostname.endsWith('.bone-marrow-dashboard.pages.dev') && url.pathname==='/api/manage' && req.method==='GET')return json({preview:true})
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
