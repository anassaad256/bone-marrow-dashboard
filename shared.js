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
