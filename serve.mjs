import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {extname} from 'node:path'
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.csv':'text/csv','.json':'application/json','.svg':'image/svg+xml','.txt':'text/plain'}
const port=Number(process.env.PORT||4179)
export const server=createServer(async(req,res)=>{
  const file=req.url.split('?')[0].replace(/^\/(monai-wave-bench\/)?/,'')||'index.html'
  try{
    if(!/^[\w-]+(?:\.[a-z0-9]+)+$/i.test(file))throw Error()
    const body=await readFile('dist/'+file)
    res.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream','Cache-Control':'no-store'})
    res.end(body)
  }catch{res.writeHead(404);res.end()}
}).listen(port,'127.0.0.1',()=>console.log('http://127.0.0.1:'+port+'/monai-wave-bench/'))
