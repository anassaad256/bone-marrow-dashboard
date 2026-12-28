const $=s=>document.querySelector(s), app=$('#app'), login=$('#login')
let data, filter='pending',query='',rows=[],busy=0, timer
const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
function notify(text='',warn=false){
 clearTimeout(timer)
 $('#msg').className=warn?'warn':''
 $('#msg').textContent=text
 if(!warn)timer=setTimeout(()=>notify(''),3500)
}
async function api(path,body){
 let res
 try{
  res=await fetch('/api/'+path,{cache:'no-store',signal:AbortSignal.timeout(15000),...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})})
  const answer=await res.json()
  if(!res.ok){
   if(res.status===401){app.hidden=true;login.hidden=false;login.querySelector('input').focus()}
   throw Object.assign(new Error(answer.error),{known:true})
  }
  if(body)try{localStorage.setItem('bm-change',crypto.randomUUID())}catch{}
  return answer
 }catch(e){throw e.known?e:new Error('Connection interrupted. Verify the last change before retrying.')}
}
async function load(){
 try{
  data=await api('state')
  login.hidden=true;app.hidden=false
  notify()
  render()
 }catch(e){if(login.hidden){notify(e.message,true);app.innerHTML='<button onclick="load()">Retry</button>'}}
}
const unlockForm=login.querySelector('form'), unlockInput=unlockForm.querySelector('input'), unlockButton=unlockForm.querySelector('button'), unlockError=$('#unlockError')
async function unlock(e){
 e?.preventDefault()
 if(unlockButton.disabled)return
 unlockError.hidden=true
 if(!unlockInput.value){unlockError.textContent='Enter the access code.';unlockError.hidden=false;return}
 unlockButton.disabled=true
 try{await api('login',{code:unlockInput.value.trim()});unlockForm.reset();await load()}
 catch(e){unlockError.textContent=e.message||'Unable to unlock. Try again.';unlockError.hidden=false;unlockInput.focus()}
 finally{unlockButton.disabled=false}
}
unlockButton.onclick=unlock
unlockForm.onsubmit=unlock
unlockInput.addEventListener('keydown',e=>{if(e.key==='Enter')unlock(e)})
window.addEventListener('storage',e=>{if(e.key==='bm-lock')location.reload()})
const settings=()=>location.hash==='#settings'
const dirty=()=>busy||rows.some(r=>r.changed||r.saving)||!!$('.panel form.dirty')
window.onbeforeunload=e=>{if(dirty()){e.preventDefault();e.returnValue=''}}
$('#dashboardLink').onclick=async e=>{
 e.preventDefault()
 if(dirty())return notify('Save or cancel your changes first.',true)
 if(!login.hidden){location.href='/';return}
 try{await api('logout',{});try{localStorage.setItem('bm-lock',crypto.randomUUID())}catch{}location.href='/'}
 catch(e){notify(e.message,true)}
}
window.onpageshow=e=>{if(e.persisted)location.reload()}
window.onhashchange=()=>{
 if(!data)return
 if(dirty()){history.replaceState(null,'',$('#grid')?'#cases':'#settings');return notify('Save or cancel your changes first.',true)}
 notify();render()
}
function render(){
 rows=[]
 $('#casesLink').className=settings()?'':'active'
 $('#settingsLink').className=settings()?'active':''
 if(settings())return preferences()
 app.innerHTML=`<div class="row spread title"><h1>Case Management</h1><div class="row"><span id="sync" class="good" role="status"></span></div></div>
 <div class="quick"><label>Quick add</label>${data.types.map(t=>`<button class="${t.age==='Pediatric'?'ped':''}" data-code="${t.prefix}">＋ ${t.prefix} <small>${t.age}</small></button>`).join('')}<button class="addtype">＋ Case type</button></div>
 <form id="typeForm" hidden><strong>New case type</strong><input aria-label="Prefix" placeholder="Prefix" maxlength="10" required pattern="[a-zA-Z]+"><select required aria-label="Age category"><option value="">Age category…</option><option>Adult</option><option value="Pediatric">Children</option></select><button class="primary" type="button" id="saveType">Add type</button><button type="button" id="cancelType">Cancel</button></form>
 <section id="grid"><div class="tools"><div class="tabs"></div>
 <label class="search"><svg width="17" height="17" viewBox="0 0 20 20" stroke="currentColor" stroke-width="2" fill="none"><circle cx="8" cy="8" r="6"/><path d="M13 13L18 18"/></svg><input type="search" id="search" aria-label="Search by case number" placeholder="Search case number" value="${esc(query)}"></label></div>
 <div class="scroll"><table><thead><tr>${['Case number','Age group','Accession','Receipt','Flow result','Sign-out','Pathologist',''].map(l=>'<th>'+l+'</th>').join('')}</tr></thead><tbody></tbody></table>
 <div class="empty" hidden></div></div>
 <footer><span id="total"></span><span><kbd>/</kbd> Search　 <kbd>N</kbd> New　 <kbd>T</kbd> Today　 <kbd>Tab</kbd> Next cell　 <kbd>Enter</kbd> Save　 <kbd>Esc</kbd> Cancel</span></footer></section>`
 $('#search').oninput=e=>{query=e.target.value;apply()}
 $('.quick').onclick=e=>{
  const b=e.target.closest('button')
  if(!b)return
  if(b.dataset.code)add(b.dataset.code)
  else{$('#typeForm').hidden=false;$('#typeForm input').focus()}
 }
 const typeForm=$('#typeForm')
 $('#cancelType').onclick=()=>{typeForm.reset();typeForm.hidden=true;notify()}
 const saveType=async e=>{
  e.preventDefault()
  const prefix=typeForm.querySelector('input').value.trim().toUpperCase(),age=typeForm.querySelector('select').value
  if(!/^[A-Z]{1,10}$/.test(prefix)||!['Adult','Pediatric'].includes(age))return notify('Enter a letter prefix and choose an age category.',true)
  if(busy)return
  busy++
  try{
   const t=await api('type',{prefix,age})
   data.types.push(t)
   const b=document.createElement('button')
   b.dataset.code=t.prefix;b.className=t.age==='Pediatric'?'ped':'';b.innerHTML='＋ '+esc(t.prefix)+' <small>'+esc(t.age)+'</small>'
   $('.addtype').before(b);typeForm.reset();typeForm.hidden=true;notify();add(prefix)
  }catch(err){notify(err.message,true)}finally{busy--}
 }
 $('#saveType').onclick=saveType
 typeForm.onsubmit=saveType
 typeForm.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches('input'))saveType(e)})
 data.cases.forEach(r=>makeRow(r))
 apply()
}
const fmt=d=>d?d.slice(5,7)+'/'+d.slice(8)+'/'+d.slice(0,4):''
function parse(s){
 s=s.trim()
 if(/^t(oday)?$/i.test(s))return today()
 const m=s.match(/^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2}|\d{4}))?$/)
 if(!m)return s
 return [m[3]?.length===2?'20'+m[3]:m[3]||today().slice(0,4),m[1].padStart(2,'0'),m[2].padStart(2,'0')].join('-')
}
function apply(){
 let pending=0,n=0
 for(const r of rows){
  const v=r.saved
  if(v.id&&!v.signout)pending++
  r.el.hidden=!!(v.id&&!r.changed&&!r.saving&&(!v.number.toLowerCase().includes(query.trim().toLowerCase())||filter!=='all'&&!!v.signout!==(filter==='completed')))
  if(!r.el.hidden)n++
 }
 const total=rows.filter(r=>r.saved.id).length
 $('.tabs').innerHTML=['pending','completed','all'].map((v,i)=>`<button data-filter="${v}" class="${filter===v?'active':''}">${['Pending','Completed','All'][i]}<b class="count">${[pending,total-pending,total][i]}</b></button>`).join('')
 $('.tabs').onclick=e=>{const b=e.target.closest('button');if(b){filter=b.dataset.filter;apply()}}
 $('.empty').hidden=!!n
 $('.empty').innerHTML=query?'No matching cases. <button id="reset">Clear search</button>':total?'No '+filter+' cases.':'<h2>No cases yet</h2><p>Choose a case type above to add the first case.</p>'
 if($('#reset'))$('#reset').onclick=()=>{query=$('#search').value='';apply()}
 $('#total').textContent=n+' visible · '+total+' saved'
 $('#sync').textContent=rows.some(r=>r.saving)?'Saving…':rows.some(r=>r.changed)?'Unsaved changes':rows.some(r=>!r.saved.id)?'Draft · Save or assign and save':'✓ All changes saved'
}
function suggest(r,prefix){
 const date=parse(r.inputs.accession.value)
 if(!/^\d{4}-\d\d-\d\d$/.test(date))return
 const stem=prefix+date.slice(2,4)+'-'
 let max=0
 for(const a of rows)if(a!==r){
  const n=a.inputs.number.value.toUpperCase()
  if(n.startsWith(stem))max=Math.max(max,Number(n.slice(stem.length))||0)
 }
 r.inputs.number.value=stem+(max+1)
 r.auto=prefix;assignAge(r)
}
function assignAge(r){
 const n=r.inputs.number.value.toUpperCase()
 const t=data.types.find(t=>t.prefix===n.match(/^[A-Z]+/)?.[0])
 r.inputs.age.value=t?.age||''
 r.inputs.age.className=t?.age==='Pediatric'?'ped':''
}
function add(prefix='BKI'){
 const r=makeRow({number:'',age:'Adult',accession:today(),receipt:'',flow:'',signout:'',staff:null},true)
 suggest(r,prefix)
 apply();$('.scroll').scrollTop=0;r.inputs.number.focus()
 r.inputs.number.setSelectionRange(prefix.length+3,r.inputs.number.value.length)
}
const cal=document.createElement('div')
cal.id='calendar'
cal.hidden=true
cal.setAttribute('role','dialog')
cal.setAttribute('aria-label','Choose date')
document.body.append(cal)
let owner
function closeCalendar(){
 owner?.setAttribute('aria-expanded','false')
 owner=null
 cal.hidden=true
}
function showCalendar(input){
 closeCalendar()
 owner=input
 input.setAttribute('aria-expanded','true')
 const selected=parse(input.value),max=today()
 const start=/^\d{4}-\d\d-\d\d$/.test(selected)&&!isNaN(Date.parse(selected))&&selected<=max?selected:max
 const month=new Date(start.slice(0,7)+'-01T12:00:00')
 function draw(){
  const y=month.getFullYear(),m=month.getMonth()
  const prefix=y+'-'+String(m+1).padStart(2,'0')+'-'
  const days=new Date(y,m+1,0).getDate()
  cal.innerHTML=`<div class="row spread"><button aria-label="Previous month" data-step="-1">‹</button><strong>${month.toLocaleDateString('en-US',{month:'long',year:'numeric'})}</strong><button aria-label="Next month" data-step="1" ${prefix.slice(0,7)>=max.slice(0,7)?'disabled':''}>›</button></div>
   <div class="days">${'Su Mo Tu We Th Fr Sa'.split(' ').map(d=>'<small>'+d+'</small>').join('')}
   ${'<span></span>'.repeat(month.getDay())}
   ${Array.from({length:days},(_,i)=>{
    const d=prefix+String(i+1).padStart(2,'0')
    return `<button aria-label="${d}" data-date="${d}" class="${d===selected?'primary':d===max?'now':''}" ${d>max?'disabled':''}>${i+1}</button>`
   }).join('')}</div>
   <div class="row spread"><button data-date="">Clear</button><button data-date="${max}">Today</button></div>`
  cal.hidden=false
  const rect=input.getBoundingClientRect()
  cal.style.left=Math.max(5,Math.min(rect.left,innerWidth-cal.offsetWidth-6))+'px'
  cal.style.top=Math.max(5,rect.bottom+cal.offsetHeight+10<=innerHeight?rect.bottom+4:rect.top-cal.offsetHeight-4)+'px'
 }
 cal.onmousedown=e=>e.preventDefault()
 cal.onclick=e=>{
  const b=e.target.closest('button')
  if(!b||b.disabled)return
  if(b.dataset.step){month.setMonth(month.getMonth()+Number(b.dataset.step));draw();return}
  closeCalendar()
  input.value=fmt(b.dataset.date)
  input.oninput();input.onchange()
 }
 draw()
}
document.addEventListener('pointerdown',e=>{if(owner&&!cal.contains(e.target)&&owner!==e.target)closeCalendar()},true)
document.addEventListener('keydown',e=>{
 if(!owner)return
 if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closeCalendar()}
 else if(e.key!=='Alt')closeCalendar()
},true)
document.addEventListener('scroll',e=>{if(!cal.contains(e.target))closeCalendar()},true)
window.addEventListener('resize',closeCalendar)

function makeRow(v,first=false){
 const el=document.createElement('tr'),err=document.createElement('tr')
 const r={el,err,saved:v,inputs:{}}
 err.innerHTML='<td class="error" role="alert" colspan="8"></td>';err.hidden=true
 if(first){rows.unshift(r);$('tbody').prepend(el,err);el.className='draft'}
 else{rows.push(r);$('tbody').append(el,err)}
 const options=data.staff.filter(p=>p.active||p.id===v.staff).map(p=>`<option value="${p.id}" ${p.active?'':'disabled'}>${esc(p.name)}</option>`).join('')
 el.innerHTML=fields.map(k=>'<td>'+ (k==='age'?'<input readonly tabindex="-1" title="Assigned by case prefix">':k==='staff'?'<select><option value="">Unassigned</option>'+options+'</select>':k==='number'?'<input placeholder="Case no." maxlength="40">':'<div class="date"><input placeholder="MM/DD/YY" title="MM/DD, MM/DD/YYYY or T for today"><button tabindex="-1" type="button">Today</button></div>')+'</td>').join('')+'<td></td>'
 function action(){
  el.lastChild.innerHTML=r.saving?'…':!r.saved.id||r.changed?'<button class="primary">Save</button><button aria-label="Cancel">×</button>':'<span class="good" title="Saved">✓</span>'
  const [save,cancel]=el.lastChild.children
  if(cancel){save.onclick=()=>commit(r);cancel.onclick=()=>reset(r)}
 }
 r.action=action
 if(!v.id){
  const group=document.createElement('div')
  group.className='assign'
  for(const p of data.staff.filter(p=>p.active).slice(0,2)){
   const b=document.createElement('button')
   b.textContent=p.name;b.title="Assign and save · Alt+"+(group.children.length+1)
   b.onclick=()=>{r.inputs.staff.value=p.id;r.changed=true;commit(r)}
   group.append(b)
  }
  el.cells[6].append(group)
 }
 fields.forEach((k,i)=>{
  const cell=el.cells[i],x=r.inputs[k]=cell.querySelector('input,select'),date=dates.includes(k)
  x.setAttribute('aria-label',$('thead tr').cells[i].textContent+' '+v.number)
  x.autocomplete='off'
  x.value=date?fmt(v[k]):v[k]??''
  if(date){
   x.parentNode.classList.toggle('filled',!!x.value)
   x.setAttribute('aria-haspopup','dialog')
   x.setAttribute('aria-expanded','false')
   x.onclick=()=>showCalendar(x)
   const b=cell.querySelector('button')
   b.setAttribute('aria-label',k+' today '+v.number)
   b.onmousedown=e=>e.preventDefault()
   b.onclick=()=>{x.value=fmt(today());edit();if(r.saved.id)commit(r);else x.focus()}
  }
  function edit(){
   if(k==='number'){r.auto=null;assignAge(r)}
   if(k==='accession'&&!r.saved.id&&!r.auto&&/^\d{4}-\d\d-\d\d$/.test(parse(x.value)))r.inputs.number.value=r.inputs.number.value.replace(/\d{2}-/,parse(x.value).slice(2,4)+'-')
   if(k==='accession'&&r.auto&&x.value.length===10)suggest(r,r.auto)
   r.changed=true;err.hidden=true
   if(date)x.parentNode.classList.toggle('filled',!!x.value)
   for(const y of Object.values(r.inputs))y.classList.remove('bad')
   action();$('#sync').textContent='Unsaved changes'
   if(date&&x.value.length===10||k==='number'&&x.value.trim())validate(r,true)
  }
  x.oninput=edit
  x.onfocus=()=>x.select?.()
  if(k==='age')x.onclick=()=>r.inputs.number.focus()
  x.onchange=()=>{if(k==='accession'&&r.auto)suggest(r,r.auto);if(r.changed&&r.saved.id)commit(r);else if(date&&x.value){const d=parse(x.value);if(/^\d{4}-\d\d-\d\d$/.test(d))x.value=fmt(d);validate(r,true)}}
  x.onkeydown=e=>{
   if(date&&e.altKey&&e.key==='ArrowDown'){e.preventDefault();showCalendar(x);return}
   if(e.key==='Escape'){e.preventDefault();reset(r)}
   if(e.key==='Enter'){e.preventDefault();commit(r,true)}
   if(e.altKey&&['1','2'].includes(e.key)&&!r.saved.id){
    e.preventDefault();el.querySelectorAll('.assign button')[+e.key-1]?.click()
   }
   if(date&&e.key.toLowerCase()==='t'&&!e.ctrlKey&&!e.metaKey){e.preventDefault();cell.querySelector('button').click()}
   if(x.tagName==='INPUT'&&['ArrowUp','ArrowDown'].includes(e.key)){
    e.preventDefault();const shown=rows.filter(a=>!a.el.hidden)
    shown[shown.indexOf(r)+(e.key==='ArrowUp'?-1:1)]?.inputs[k].focus()
   }
  }
  x.onpaste=e=>{
   const s=e.clipboardData.getData('text/plain').replace(/[\r\n]+$/,'')
   if(!/[\t\n]/.test(s))return
   e.preventDefault()
   const matrix=s.split(/\r?\n/).map(l=>l.split('\t'))
   if(matrix.some(a=>a.length+i>7)||matrix.length>100)return notify('Paste up to 100 rows within the seven columns.',true)
   const visible=rows.filter(a=>!a.el.hidden),start=visible.indexOf(r)
   if(v.id&&matrix.length>visible.length-start)return notify('Paste exceeds visible cases. Use Quick add to add rows.',true)
   const batch=matrix.map((a,j)=>{
    const dest=v.id?visible[start+j]:j?makeRow({...v},true):r
    a.forEach((value,h)=>{
     const key=fields[i+h],input=dest.inputs[key]
     if(input.options)input.value=[...input.options].find(o=>!o.disabled&&o.text.toLowerCase()===value.trim().toLowerCase())?.value||''
     else input.value=value.trim()
     input.oninput()
    });assignAge(dest);validate(dest);return dest
   })
   apply();notify('Review pasted cells before saving.')
   const b=document.createElement('button');b.textContent='Save pasted rows';b.onclick=()=>{notify();batch.filter(a=>a.changed&&rows.includes(a)).forEach(a=>commit(a))}
   clearTimeout(timer);$('#msg').append(b)
  }
 })
 assignAge(r);action();return r
}
function reset(r){
 if(r.saving)return
 if(!r.saved.id){r.el.remove();r.err.remove();rows.splice(rows.indexOf(r),1)}
 else{
  for(const [k,x] of Object.entries(r.inputs)){
   x.value=dates.includes(k)?fmt(r.saved[k]):r.saved[k]??'';x.classList.remove('bad')
   if(dates.includes(k))x.parentNode.classList.toggle('filled',!!x.value)
  }
  assignAge(r);r.changed=false;r.err.hidden=true;r.action()
 }
 apply()
}
function problem(r,k,msg){
 r.err.hidden=false;r.err.firstChild.textContent=msg
 if(k)r.inputs[k].classList.add('bad')
}
function validate(r,partial=false){
 const v={...r.saved}
 for(const [k,x] of Object.entries(r.inputs))v[k]=dates.includes(k)?parse(x.value):k==='staff'?(x.value?Number(x.value):null):x.value.trim()
 v.number=v.number.toUpperCase()
 const duplicate=v.number&&rows.some(a=>a!==r&&a.inputs.number.value.trim().toLowerCase()===v.number.toLowerCase())
 const err=duplicate?['number','This case number already exists.']:check(v)||coding(v,data.types)
 if(err){if(!partial||!['staff','number'].includes(err[0])||duplicate||err[0]==='number'&&/-[0-9]+$/.test(v.number))problem(r,...err);return}
 return v
}
async function commit(r,advance=false){
 if(r.saving){r.again=true;return}
 if(!r.changed&&r.saved.id)return
 const v=validate(r)
 if(!v)return
 const fresh=!v.id
 if(!fresh&&fields.every(k=>r.saved[k]===v[k])){reset(r);return}
 for(const k of dates)r.inputs[k].value=fmt(v[k])
 r.saving=true;r.changed=false;r.action();apply()
 try{
  r.saved=await api('case',v);r.auto=null
  r.el.querySelector('.assign')?.remove();r.el.className='';r.err.hidden=true
  if(!r.changed)r.inputs.number.value=r.saved.number
  for(const k of fields)r.inputs[k].setAttribute('aria-label',$('thead tr').cells[fields.indexOf(k)].textContent+' '+r.saved.number)
  if(r.again&&r.changed)validate(r)
  if(fresh&&advance&&r.el.contains(document.activeElement))add(v.number.match(/^[A-Z]+/)[0])
 }catch(e){r.changed=true;r.again=false;problem(r,null,e.message)}
 finally{
  r.saving=false;r.action()
  if(r.again){r.again=false;if(r.changed)commit(r)}
  apply()
 }
}
document.addEventListener('keydown',e=>{
 if(!$('#grid')||e.ctrlKey||e.metaKey||e.altKey||e.target.matches('input,select'))return
 if(e.key==='/'){e.preventDefault();$('#search').focus()}
 if(e.key.toLowerCase()==='n'){e.preventDefault();add()}
})
function preferences(){
 app.innerHTML=`<div class="title"><h1>Settings</h1></div><div class="grid">
 <section class="panel"><h2>Pathologists</h2><p>Renaming updates the displayed name on all cases. Deactivating keeps past assignments and removes the name from new cases.</p>
 ${[...data.staff,{}].map(p=>`<form><input aria-label="Pathologist name" maxlength="60" required value="${esc(p.name||'')}" placeholder="New pathologist">${p.id?`<span class="pill ${p.active?'':'off'}">${p.active?'Active':'Inactive'}</span><button value="toggle" type="submit">${p.active?'Deactivate':'Activate'}</button>`:''}<button class="primary">${p.id?'Save':'＋ Add'}</button></form>`).join('')}</section>
 <section class="panel"><h2>Turnaround targets</h2><p>Business days from accession. Changes apply to all dashboard date ranges.</p>
 <form id="targets">${['Receipt','Flow result','Sign-out'].map((l,i)=>`<label style="width:100%;display:grid;grid-template-columns:1fr 88px;align-items:center">${l}<input style="width:100%" type="number" required min="0" max="365" value="${data.targets[dates[i+1]]}"></label>`).join('')}<button class="primary">Save targets</button></form></section></div>`
 app.querySelectorAll('form').forEach((f,i)=>{
  const toggle=f.querySelector('[value=toggle]')
  const saveButton=f.querySelector('.primary')
  saveButton.type='button'
  if(toggle)toggle.type='button'
  const cancel=document.createElement('button')
  cancel.type='button';cancel.textContent='Reset';cancel.hidden=true;f.append(cancel)
  cancel.onclick=()=>{f.reset();f.classList.remove('dirty');cancel.hidden=true;notify()}
  f.oninput=()=>{f.classList.add('dirty');cancel.hidden=false}
  const saveSetting=async(e,submitter)=>{
   e.preventDefault()
   if(busy)return
   if(!f.reportValidity())return
   if([...app.querySelectorAll('form.dirty')].some(g=>g!==f))return notify('Save one form at a time. Reset the other changes first.',true)
   const p=data.staff[i]||{active:1}
   busy++
   try{
    if(f.id==='targets')data.targets=await api('targets',{...data.targets,...Object.fromEntries([...f.querySelectorAll('input')].map((x,j)=>[dates[j+1],+x.value]))})
    else data.staff[i]=await api('staff',{...p,name:f.querySelector('input').value,active:submitter?.value==='toggle'?1-p.active:p.active})
    preferences();notify('Settings saved.')
   }catch(err){notify(err.message,true)}finally{busy--}
  }
  saveButton.onclick=e=>saveSetting(e,saveButton)
  if(toggle)toggle.onclick=e=>saveSetting(e,toggle)
  f.onsubmit=e=>saveSetting(e,e.submitter)
  f.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches('input'))saveSetting(e,saveButton)})
 })
}
load()

