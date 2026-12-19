import {readFile} from 'node:fs/promises'
import {gunzipSync} from 'node:zlib'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import '../build.mjs'
const read=name=>readFile('dist/'+name,'utf8')
for(const file of ['app.js','tank.js'])execFileSync(process.execPath,['--check','dist/'+file])
const html=await read('index.html')
for(const [,path] of html.matchAll(/(?:href|src)="([^"]+)"/g)){
  if(path==='https://github.com/loaff123/monai-wave-bench')continue
  assert(path.startsWith('./'))
  assert((await read(path)).length)
}
const d=JSON.parse(await read('data.json'))
assert.equal(d.t.length,451)
const rows=(await read('aligned.csv')).trim().split(/\r?\n/).slice(1).map(s=>s.split(',').map(n=>n===''?null:Number(n)))
assert.equal(rows.length,451)
for(let j=0;j<451;j++){
  assert.equal(d.t[j],j/20)
  assert.deepEqual(rows[j],[j/20,...['base','lab','changed'].flatMap(name=>d[name].map(a=>a[j]))])
}
for(const name of ['base','lab','changed']){
  for(const [i,p] of d.peaks[name].entries()){
    assert.equal(d[name][i].length,451)
    if(p.t===null){assert.equal(p.flag,'missing');continue}
    assert.equal(d[name][i][Math.round(p.t*20)],p.mm)
  }
  if(name==='lab')continue
  const bytes=gunzipSync(await readFile('dist/'+name+'.bin'))
  assert.equal(bytes.length,160*100*(2+4*226))
  assert(bytes.readInt16LE(0)<-12000)
}
assert.equal(d.peaks.lab[1].t,17)
assert.equal(d.peaks.lab[1].mm.toFixed(2),'38.95')
assert.equal(d.peaks.base[1].mm.toFixed(2),'41.51')
assert.equal(d.peaks.lab[0].flag,'multiple')
const checks=(await read('checks.csv')).trim().split(/\r?\n/).slice(1)
assert.equal(checks.length,12)
assert(checks.every(row=>row.endsWith(',pass')))
const parity=(await read('parity.csv')).trim().split(/\r?\n/).slice(1)
assert.equal(parity.length,226)
for(const line of parity){
  const [,h,u,v,wet,disagreements,gauge]=line.split(',').map(Number)
  assert(Math.max(h,u,v)<=1e-6 && wet>0 && !disagreements && gauge<=1e-9)
}
console.log('Static links, 4,059 aligned heights, 9 peak records, field packs, solver checks and 226 parallel comparisons passed.')
