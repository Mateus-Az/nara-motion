import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import {createServer,fileFor} from '../server.mjs'

test('only what the page loads has a file behind it',()=>{
  for(const path of ['/','/index.html','/src/app/main.js','/src/app/style.css','/data/poses.bin','/node_modules/three/build/three.module.js'])
    assert.ok(fileFor(path),path)
  for(const path of ['/server.mjs','/package.json','/README.md','/test/routes.test.mjs','/tools/kimodo.py','/.git/config',
    '/src/../package.json','/src/.hidden.js','/src/%2e%2e/package.json','/node_modules/three/package.json'])
    assert.equal(fileFor(path),null,path)
})

test('answers its own names only, and reading requests only',async()=>{
  const server=createServer(['127.0.0.1']);await new Promise(done=>server.listen(0,'127.0.0.1',done))
  const ask=(headers,method='GET',path='/')=>new Promise((done,fail)=>http.request(
    {port:server.address().port,host:'127.0.0.1',path,method,headers},response=>{response.resume();done(response)}).on('error',fail).end())
  try{
    const page=await ask({})
    assert.equal(page.statusCode,200)
    assert.equal((await ask({'If-None-Match':page.headers.etag})).statusCode,304)
    assert.equal((await ask({Host:'elsewhere.example'})).statusCode,403)
    assert.equal((await ask({},'POST')).statusCode,405)
    assert.equal((await ask({},'GET','/nothing.js')).statusCode,404)
  }finally{server.close();server.closeAllConnections()}
})
