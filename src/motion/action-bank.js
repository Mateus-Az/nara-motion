import {prepare} from './preparation.js'
import {width} from './format.js'

// The event takes, in a file of their own so that replacing the locomotion
// takes never loses them. Loads in the browser and in Node alike.
async function resource(ext){
  const url=new URL('../../data/actions.'+ext,import.meta.url)
  if(url.protocol==='file:'){
    const {readFile}=await import('node:fs/promises')
    const bytes=await readFile(url)
    return bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)
  }
  const response=await fetch(url)
  if(!response.ok)throw Error(url.href)
  return response.arrayBuffer()
}
const [bytes,meta]=await Promise.all([resource('bin'),resource('json')])
const {ranges,count}=JSON.parse(new TextDecoder().decode(meta))
if(!ranges.length||ranges.at(-1)[2]!==count||bytes.byteLength!==count*width*4)
  throw Error('data/actions.bin does not match data/actions.json')
export const events=[new Float32Array(bytes),ranges]
prepare(...events)
