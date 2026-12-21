// The takes of getting up, in a file of their own. Loads in the browser and in Node alike.
import {width} from '../motion/format.js'

async function resource(ext){
  const url=new URL('../../data/getup.'+ext,import.meta.url)
  if(url.protocol==='file:'){
    const bytes=await (await import('node:fs/promises')).readFile(url)
    return bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)
  }
  const response=await fetch(url)
  if(!response.ok)throw Error(url.href)
  return response.arrayBuffer()
}
const [bytes,meta]=await Promise.all([resource('bin'),resource('json')])
const {ranges,count}=JSON.parse(new TextDecoder().decode(meta))
if(!ranges.length||bytes.byteLength!==count*width*4)throw Error('data/getup.bin does not match data/getup.json')
// Rows as in motion/format.js, but the whole take in one floor frame: where she stands at the end, facing +Z.
export const data=new Float32Array(bytes),takes=ranges.map(([name,from,to])=>({name,from,to}))
