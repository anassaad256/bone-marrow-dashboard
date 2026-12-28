// Synthetic preview, scoped to a single tab. Never used with a D1 binding.
function sandbox(path,data){
  const read=()=>JSON.parse(sessionStorage.getItem('marrow-demo'))
  const db=read() || sample(new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Detroit'}).format(Date.now()))
  if(path==='login'){
    if(data.code!=='preview') throw Error('Use the sample code shown above.')
    sessionStorage.setItem('sample-access','yes')
    return {}
  }
  if(path==='logout'){sessionStorage.removeItem('sample-access');return {}}
  if(path==='manage')return sessionStorage.getItem('sample-access')?db:null
  if(path==='staff'){
    const name=data.name.trim(),id=Number(data.id)
    if(!name||db.staff.some(p=>p.id!==id&&p.name.toLowerCase()===name.toLowerCase())) throw Error('Choose a unique name.')
    if(id)Object.assign(db.staff.find(p=>p.id===id),{name,active:+!!data.active})
    else db.staff.push({id:db.staff.length+1,name,active:1})
    if(!db.staff.some(p=>p.active))throw Error('Keep at least one active pathologist.')
  }
  if(path==='targets'){
    for(const k of Object.keys(db.targets))db.targets[k]=Number(data[k])
    if(db.targets.outlier<db.targets.signout)throw Error('Check outlier threshold.')
  }
  if(path==='case'){
    const id=Number(data.id), number=data.number.trim().toUpperCase()
    if(!number || db.rows.some(r=>r.number===number&&r.id!==id))throw Error('Enter a unique case number.')
    if([data.flow,data.receipt,data.signout].some(v=>v&&v<data.accession)) throw Error('Check dates.')
    const row={...data,number,staff:Number(data.staff),id:id||db.rows.length+1}
    if(id)Object.assign(db.rows.find(r=>r.id===id),row)
    else db.rows.unshift(row)
  }
  sessionStorage.setItem('marrow-demo',JSON.stringify(db))
  return {}
}
