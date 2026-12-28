const fs=require('node:fs'),cp=require('node:child_process')
if(!fs.existsSync('wrangler.jsonc'))fs.copyFileSync('local.jsonc','wrangler.jsonc')
const file=require.resolve('wrangler/bin/wrangler.js')
if(!fs.existsSync('.dev.vars')) {
 const code=process.env.ACCESS_CODE
 if(!code||!/^[A-Za-z0-9_-]+$/.test(code))throw Error('Set ACCESS_CODE to the shared code for this local run.')
 fs.writeFileSync('.dev.vars','ACCESS_CODE='+code+'\n',{mode:0o600,flag:'wx'})
}
for(const args of [['d1','migrations','apply','DB','--local'],['pages','dev','--ip','127.0.0.1','--port','8799']]){
 const r=cp.spawnSync(process.execPath,[file,...args],{stdio:'inherit',env:{...process.env,WRANGLER_SEND_METRICS:'false'}})
 if(r.status!==0)process.exit(r.status||1)
}
