let demo=false
const $=s=>document.querySelector(s)
const view=$('#view'), notice=$('#notice'), modal=$('dialog'), editor=$('#editor')
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
const keys=['receipt','flow','signout']
const labels={receipt:'Receipt',flow:'Flow result',signout:'Sign-out',outlier:'Outlier',accession:'Accession'}
const localDate=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Detroit'}).format(new Date())
const iso=d=>d.toISOString().slice(0,10)
const format=d=>d?new Date(d).toLocaleDateString('en-US',{timeZone:'UTC',month:'short',day:'numeric',year:'2-digit'}):'—'
let status='Pending',search='',state,seq=0
const options=(staff,id)=>staff.map(p=>`<option value="${p.id}" ${p.id==id?'selected':''}>${esc(p.name)}${p.active?'':' (inactive)'}</option>`).join('')
async function api(path,data){
  if(demo){
    const value=sandbox(path,data)
    if(!value)login()
    return value
  }
  const res=await fetch('/api/'+path,data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})
  const value=await res.json()
  if(path==='manage' && value.preview && location.hostname.endsWith('.bone-marrow-dashboard.pages.dev')){
    demo=true
    document.getElementById('sample').textContent='Sample data only · Use code “preview” · Changes last in this tab only. Do not enter real cases.'
    return api(path)
  }
  if(res.status===401){login();return null}
  if(!res.ok) throw Error(value.error)
  return value
}
const table=(title,headers,rows)=>`<section><h2>${title}</h2><table><thead><tr>${headers.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')||`<tr><td colspan="${headers.length}">No cases in this selection.</td></tr>`}</tbody></table></section>`
function login(){
  state=null
  modal.close()
  editor.innerHTML=''
  view.innerHTML=`<section class="login"><h2>${location.hash==='#settings'?'Settings':'Case management'}</h2><form data-api="login"><label class="wide">Shared code<input class="wide" type="password" name="code" required autocomplete="off"></label><button class="primary wide">Unlock</button></form></section>`
  $('input').focus()
}
function management(){
  view.innerHTML=`<div class="row"><h1>Case management</h1><div class="actions"><button id="settings">Settings</button><button id="lock">Lock</button><button class="primary" id="add">+ Add case</button></div></div>
  <div class="row"><div class="actions"><label>Case number<input type="search" id="search" placeholder="Search cases" value="${esc(search)}"></label>
  <label>Status<select id="status">${['Pending','Signed out','All'].map(s=>`<option ${s===status?'selected':''}>${s}</option>`).join('')}</select></label><button id="refresh">Refresh</button></div><small>Today records the date immediately · Eastern time</small></div><div id="rows"></div>`
  $('#settings').onclick=()=>location.hash='settings'
  $('#add').onclick=()=>edit({})
  $('#lock').onclick=async()=>{login();await api('logout',{})}
  $('#refresh').onclick=()=>render()
  $('#search').oninput=e=>{search=e.target.value;rows()}
  $('#status').onchange=e=>{status=e.target.value;rows()}
  rows()
}
function rows(){
  const list=state.rows.filter(r=>r.number.includes(search.trim().toUpperCase())&&(status==='All'||(r.signout?'Signed out':'Pending')===status))
  $('#rows').innerHTML=table(`Cases · ${list.length}`,['Case','Group','Pathologist','Accession','Receipt','Flow','Sign-out',''],list.map(r=>`<tr><td>${esc(r.number)}</td><td>${r.age}</td><td>${esc(state.staff.find(p=>p.id===r.staff)?.name)}</td><td>${format(r.accession)}</td>${keys.map(k=>`<td>${r[k]?format(r[k]):`<button data-id="${r.id}" data-day="${k}" aria-label="${labels[k]} today for ${esc(r.number)}">+ Today</button>`}</td>`).join('')}<td><button data-id="${r.id}">Edit</button></td></tr>`))
  $('#rows').onclick=async e=>{
    const {id,day}=e.target.dataset
    if(!id)return
    const r=state.rows.find(x=>x.id==id)
    if(!day)return edit(r)
    e.target.disabled=true
    try{if(await api('case',{...r,[day]:localDate()})) await render('Milestone saved.')}
    finally{e.target.disabled=false}
  }
}
function edit(r){
  editor.dataset.api='case'
  editor.innerHTML=`<h2 class="wide">${r.id?'Edit':'Add'} case</h2>
    <input type="hidden" name="id" value="${r.id||''}"><input type="hidden" name="version" value="${r.version||''}">
    <label class="wide">Case number<input name="number" maxlength="40" required value="${esc(r.number)}" autofocus autocomplete="off"></label>
    <label>Age group<select name="age" required><option value="">Choose group</option>${['Adult','Pediatric'].map(a=>`<option ${a===r.age?'selected':''}>${a}</option>`).join('')}</select></label>
    <label>Pathologist<select name="staff" required><option value="">Choose pathologist</option>${options(state.staff.filter(p=>p.active||p.id===r.staff),r.staff)}</select></label>
    ${['accession',...keys].map(k=>`<label>${labels[k]}<input type="date" name="${k}" min="${demo?'2025-01-01':'2026-12-28'}" max="${localDate()}" ${k==='accession'?'required':''} value="${r[k]||(k==='accession'?localDate():'')}"></label>`).join('')}
    <p class="wide">Leave unfinished dates blank. Do not enter patient names or MRNs.</p><div class="error" role="alert"></div>
    <button type="button" id="cancel">Cancel</button><button class="primary">Save case</button>`
  $('#cancel').onclick=()=>modal.close()
  modal.showModal()
}
function settings(){
  view.innerHTML=`<div class="row"><h1>Settings</h1><a class="button" href="#cases">Back to cases</a></div>
    <section class="settings"><h2>Pathologists</h2><p>Rename to correct a label everywhere. For a replacement, add the new person and deactivate the previous one.</p>
    ${[...state.staff,{}].map(p=>`<form data-api="staff"><input type="hidden" name="id" value="${p.id||''}"><label>${p.id?'Display name':'New pathologist'}<input name="name" value="${esc(p.name)}" required maxlength="60"></label>
    ${p.id?`<label><input type="checkbox" name="active" ${p.active?'checked':''}> Active</label>`:''}<button>${p.id?'Save':'Add'}</button></form>`).join('')}</section>
    <section><h2>Targets in business days</h2><form data-api="targets">${[...keys,'outlier'].map(k=>`<label>${labels[k]}<input name="${k}" type="number" min="0" max="365" required value="${state.targets[k]}"></label>`).join('')}<button class="primary">Save targets</button></form></section>`
}
document.addEventListener('submit',async e=>{
  const f=e.target, path=f.dataset.api
  if(!path)return
  e.preventDefault()
  const data=Object.fromEntries(new FormData(f))
  const button=f.querySelector('button:not([type=button])')
  button.disabled=true
  try{
    if(!await api(path,data))return
    if(path==='case'){status=data.signout?'Signed out':'Pending';search=''}
    await render(path==='login'?'':'Saved.')
  }finally{button.disabled=false}
})
window.onunhandledrejection=e=>{(modal.open?$('.error'):notice).textContent=e.reason.message}
async function render(message=''){
  const n=++seq
  modal.close()
  editor.innerHTML=''
  state=null
  notice.textContent=''
  const page=location.hash.slice(1)
  document.querySelectorAll('nav a').forEach(a=>a.classList.toggle('current',a.hash===(page==='settings'?'#settings':'#cases')))
  view.textContent='Loading…'
  let d
  try{d=await api('manage')
  }catch(e){
    if(seq!==n)return
    view.innerHTML='<h2>Unavailable</h2><button id="retry">Try again</button>'
    $('#retry').onclick=()=>render()
    notice.textContent=e.message
    return
  }
  if(!d||seq!==n)return
  state=d
  page==='settings'?settings():management()
  notice.textContent=message
}
window.onhashchange=()=>render()
window.onpageshow=e=>{if(e.persisted)render()}
render()
