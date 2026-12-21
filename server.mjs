// Serves the page and the files it loads, nothing else. No dependency.
import {createReadStream} from 'node:fs'
import {realpath,stat} from 'node:fs/promises'
import http from 'node:http'
import path from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'

const root=path.dirname(fileURLToPath(import.meta.url))
const allowed=/^\/(index\.html|(src|data|examples|node_modules\/three\/build)\/[\w./-]+)$/
const types={
  '.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8',
  '.json':'application/json','.bin':'application/octet-stream',
}

// The file behind a URL path, or null when the page has no business with it.
export function fileFor(pathname){
  const name=pathname.endsWith('/')?pathname+'index.html':pathname
  if(!allowed.test(name)||name.split('/').some(part=>part.startsWith('.'))||!types[path.extname(name)])return null
  return path.join(root,...name.split('/'))
}

export function createServer(names){
  return http.createServer(async(request,response)=>{
    const answer=(status,headers={})=>response.writeHead(status,{'X-Content-Type-Options':'nosniff',...headers})
    // Another site must not reach this server through a name of its own.
    const asked=(request.headers.host??'').replace(/:\d+$/,'')
    if(!names.includes(asked))return answer(403).end()
    if(!['GET','HEAD'].includes(request.method))return answer(405,{Allow:'GET, HEAD'}).end()
    try{
      const file=fileFor(new URL(request.url,'http://localhost').pathname)
      const info=file&&await stat(file)
      if(!info?.isFile())return answer(404).end()
      const tag=`"${info.mtimeMs}-${info.size}"`
      if(request.headers['if-none-match']===tag)return answer(304,{ETag:tag}).end()
      answer(200,{'Content-Type':types[path.extname(file)],'Content-Length':info.size,'Cache-Control':'no-cache',ETag:tag})
      if(request.method==='HEAD')return response.end()
      createReadStream(file).on('error',()=>response.destroy()).pipe(response)
    }catch{
      if(response.headersSent)response.destroy()
      else answer(404).end()
    }
  })
}

if(process.argv[1]&&import.meta.url===pathToFileURL(await realpath(process.argv[1])).href){
  const host=process.env.HOST||'127.0.0.1',port=Number(process.env.PORT||8737)
  if(['0.0.0.0','::','[::]'].includes(host)){
    console.error('Refusing to listen on every interface. Set HOST to one address.')
    process.exit(1)
  }
  createServer(['127.0.0.1','localhost',host]).listen(port,host,()=>console.log(`Nara Motion: http://${host}:${port}/`))
    .on('error',error=>{console.error(error.message);process.exit(1)})
}
