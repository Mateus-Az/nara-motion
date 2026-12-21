// Events: marks in order on a made-up jump, and on every event take of the bank the exit comes soon after the push.
import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import {marksOf} from '../src/motion/actions.js'
import {body,width,hz} from '../src/motion/format.js'
import {named} from '../src/motion/takes.js'

test('marks of a made-up jump',()=>{
  const n=120,data=new Float32Array(n*width),bump=(t,from,to)=>t>from&&t<to?Math.sin(Math.PI*(t-from)/(to-from)):0
  for(let i=0;i<n;i++){
    const r=i*width+body,t=i/hz,flight=.35*bump(t,.7,1.1)
    data[r+1]=.93+flight-.15*bump(t,.4,.7)-.12*bump(t,1.1,1.4);data[r+6]=data[r+7]=flight>0?0:1
  }
  const m=marksOf(data,0,n),why=JSON.stringify(m)
  assert.ok(m.start<m.push&&m.push<m.contact&&m.contact<=m.low&&m.low<=m.exit,why)
  assert.ok(Math.abs(m.push/hz-.7)<.05&&Math.abs(m.contact/hz-1.1)<.05,why)
})
const file=ext=>new URL('../data/actions.'+ext,import.meta.url)
test('marks of the event takes',{skip:!existsSync(file('json'))&&'needs data/actions.bin'},()=>{
  const b=readFileSync(file('bin')),data=new Float32Array(b.buffer.slice(b.byteOffset,b.byteOffset+b.length))
  const {ranges}=JSON.parse(readFileSync(file('json')))
  assert.ok(ranges.length>0&&ranges.every(([name])=>named.event.test(name)))
  for(const [name,a,e] of ranges){
    const m=marksOf(data,a,e),why=name+' '+JSON.stringify(m)
    assert.ok(m.start<=m.push&&m.push<m.contact&&m.contact<=m.low&&m.low<=m.exit&&m.exit<e-a,why)
    assert.ok((m.exit-m.push)/hz<(/deslize|transpor/.test(name)?2.2:1.3),'leaves late: '+why)
  }
})
