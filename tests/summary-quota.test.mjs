import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..')
const bundle=await build({entryPoints:[path.join(root,'worker/index.ts')],bundle:true,platform:'node',format:'esm',write:false})
const {default:worker}=await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)

async function read(message){
  const previous=globalThis.fetch
  const previousError=console.error
  // O erro de IA e esperado neste teste; o stack do bundle gera megabytes no CI.
  console.error=()=>{}
  globalThis.fetch=async()=>new Response(`<article><p>${'A empresa anunciou uma atualização do serviço. '.repeat(20)}</p></article>`,{headers:{'content-type':'text/html'}})
  const written=[]
  const DB={
    prepare:sql=>({bind(){return this},first:async()=>({id:'1',title:'Título',excerpt:'Resumo',source_name:'Fonte',source_url:'https://example.com/a',body_pt:null}),run:async()=>{written.push(sql);return {meta:{changes:1}}},sql}),
    batch:async statements=>{written.push(...statements.map(s=>s.sql))},
  }
  const AI={run:async()=>{throw new Error(message)}}
  try{
    const response=await worker.fetch(new Request('https://x/api/articles/noticia/read',{method:'POST'}),{DB,AI},{waitUntil(){},passThroughOnException(){}})
    return {status:response.status,written:written.join('\n')}
  }finally{globalThis.fetch=previous;console.error=previousError}
}

test('cota de IA esgotada devolve a vaga e libera a notícia',async()=>{
  const {status,written}=await read('4006: you have used up your daily free allocation of 10,000 neurons')
  assert.equal(status,429)
  assert.match(written,/requested=requested-1/)
  assert.match(written,/body_requested_at=NULL/)
})

test('outras falhas continuam contando na cota e bloqueando por uma hora',async()=>{
  const {status,written}=await read('falha qualquer')
  assert.equal(status,422)
  assert.doesNotMatch(written,/requested=requested-1|body_requested_at=NULL/)
})
