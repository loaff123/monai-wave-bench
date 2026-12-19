import {mkdir,copyFile,readdir} from 'node:fs/promises'
const assets=['index.html','wave.svg','app.js','tank.js','style.css','aligned.csv','data.json','base.bin','changed.bin','ANUGA-LICENSE.txt','Apache-2.0.txt']
const files=[...assets.map(f=>'site/'+f),'results/scores.csv','results/runs.csv','results/parity.csv','solver/checks.csv']
await mkdir('dist',{recursive:true})
const names=files.map(f=>f.split('/')[1])
for(const name of await readdir('dist')){
  if(!names.includes(name)) throw Error('Unexpected dist entry: '+name+'. Build into a clean directory.')
}
for(const [i,path] of files.entries()) await copyFile(path,'dist/'+names[i])
console.log('Built '+names.length+' static files in dist/')
