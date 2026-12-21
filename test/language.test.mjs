import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {names} from '../src/body/mannequin.js'
import {decimal,pickLanguage,say,speak,words} from '../src/app/language.js'
import {all,groups} from '../src/app/routes.js'

test('both languages have the same keys, none empty',()=>{
  assert.deepEqual(Object.keys(words.pt).sort(),Object.keys(words.en).sort())
  for(const [language,list] of Object.entries(words))for(const [key,word] of Object.entries(list))assert.ok(word.trim(),language+' '+key)
})

test('every route, group, event, joint and word of the page has a translation',async()=>{
  const page=await readFile(new URL('../index.html',import.meta.url),'utf8')
  const used=[
    ...all.map(route=>'route.'+route.id),
    ...groups.map(([group])=>'group.'+group),
    ...all.flatMap(route=>(route.at??[]).map(([,event])=>'event.'+event)),
    ...names.map(([bone])=>'bone.'+bone),
    ...[...page.matchAll(/data-(?:say|name)="([^"]+)"/g)].map(match=>match[1]),
  ]
  for(const key of used)assert.ok(words.en[key],key)
  const routes=Object.keys(words.en).filter(key=>key.startsWith('route.'))
  assert.equal(routes.length,all.length,'a name without a route')
})

test('the language is the remembered one, then the browser\'s, then English',()=>{
  assert.equal(pickLanguage('en','pt-BR'),'en')
  assert.equal(pickLanguage(null,'pt-PT'),'pt')
  assert.equal(pickLanguage('nonsense','fr'),'en')
  speak('pt');assert.equal(say('route.jog'),'Trote');assert.equal(decimal(1.5),'1,50')
  speak('en');assert.equal(decimal(1.5),'1.50')
})
