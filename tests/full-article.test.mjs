import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..')
const bundle=await build({entryPoints:[path.join(root,'worker/fullArticle.ts')],bundle:true,platform:'node',format:'esm',write:false})
const {extractArticleText,createOriginalReport}=await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)

test('extrai o corpo da notícia de dados estruturados sem incluir navegação',()=>{
  const body='A reportagem apresenta detalhes técnicos e dados divulgados pela fonte. '.repeat(24)
  const html=`<nav>Assine agora</nav><script type="application/ld+json">${JSON.stringify({'@type':'NewsArticle',articleBody:body})}</script>`
  assert.equal(extractArticleText(html),body.trim())
})

test('recusa página sem texto suficiente para elaborar uma matéria',()=>{
  assert.equal(extractArticleText('<article><p>Leia a matéria após assinar.</p></article>'),'')
})

test('gera cobertura em português a partir de texto público e guarda apenas a redação nova',async()=>{
  const previous=globalThis.fetch
  const source='A fonte descreve o lançamento de um produto tecnológico, informa a data de disponibilidade e detalha limitações para o público brasileiro. '.repeat(18)
  globalThis.fetch=async()=>new Response(`<script type="application/ld+json">${JSON.stringify({articleBody:source})}</script>`,{headers:{'content-type':'text/html'}})
  const paragraph='A publicação apresenta uma novidade tecnológica e explica como ela pode afetar o uso do serviço. O relato informa que alguns recursos dependem de disponibilidade e que ainda existem limitações para parte do público. '
  const paragraphs=Array.from({length:5},()=>`${paragraph} A cobertura explica outro aspecto do anúncio sem reproduzir a redação original.`)
  const ai={run:async()=>({response:JSON.stringify({paragraphs})})}
  try{
    const result=await createOriginalReport(ai,{title:'Empresa anuncia atualização de produto',excerpt:'A fonte publicou detalhes sobre uma atualização.',source_name:'Fonte de teste',source_url:'https://example.com/artigo'})
    assert.equal(result.split('\n\n').length,5)
    assert.ok(result.length>=1200)
  }finally{globalThis.fetch=previous}
})

test('reescreve um rascunho que copiou trechos longos da fonte',async()=>{
  const previous=globalThis.fetch
  const source='A fonte informa que o serviço recebeu atualizações e explica as condições de acesso para o público brasileiro. '.repeat(20)
  globalThis.fetch=async()=>new Response(`<script type="application/ld+json">${JSON.stringify({articleBody:source})}</script>`,{headers:{'content-type':'text/html'}})
  const original='O serviço ganhou novidades, segundo o anúncio, e a disponibilidade depende das condições de acesso descritas para o público brasileiro. A cobertura destaca o funcionamento informado e os limites divulgados pela empresa. '
  let calls=0
  const ai={run:async()=>({response:JSON.stringify({paragraphs:++calls===1?Array(5).fill(source.slice(0,260)):Array(5).fill(original+' O texto evita reproduzir a construção da reportagem de origem.')})})}
  try{
    const result=await createOriginalReport(ai,{title:'Serviço recebe atualização',excerpt:'A fonte descreve mudanças no serviço.',source_name:'Fonte de teste',source_url:'https://example.com/artigo'})
    assert.equal(calls,2)
    assert.ok(result.includes('O serviço ganhou novidades'))
  }finally{globalThis.fetch=previous}
})
