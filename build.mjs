// Run node build.mjs before committing. Inline each page's code to remove
// the second script request, and only allow the exact generated scripts.
import {readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
const read=f=>readFileSync(f,'utf8')
const worker=read('docs/_worker.js')
const shared=worker.slice(worker.indexOf('const json='),worker.indexOf('let ready'))
const hashes=[]
for(const [page,asset] of [['index','dashboard'],['entry','app']]){
  const html=read('src/'+page+'.html')
  const script='\n(()=>{\n'+shared+read('src/sandbox.js')+'\n'+read('src/'+asset+'.js')+'\n})();\n'
  hashes.push("'sha256-"+createHash('sha256').update(script).digest('base64')+"'")
  writeFileSync('docs/'+page+'.html',html.replace(/<script[^>]*><\/script>/,()=>'<script>'+script+'</script>'))
}
writeFileSync('docs/_headers',`/*
  Content-Security-Policy: default-src 'self'; script-src ${hashes.join(' ')}; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
  Cache-Control: no-store
`)
