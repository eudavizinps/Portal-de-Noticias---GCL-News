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

test('encontra o texto quando o cabeçalho e a matéria usam artigos separados',()=>{
  const body='A empresa anunciou uma parceria para distribuir notícias em seu assistente virtual. '.repeat(20)
  const html=`<article class="article-header"><h1>Notícia</h1><p>Publicado hoje</p></article><article class="article-content"><figure><figcaption>Legenda da imagem</figcaption></figure><details><p>Resumo automático</p></details><p>${body}</p></article>`
  assert.equal(extractArticleText(html),body.trim())
})

function articleSource(text){
  return `<script type="application/ld+json">${JSON.stringify({articleBody:text})}</script>`
}

test('publica uma cobertura apenas quando os fatos têm evidência e o texto passa na checagem',async()=>{
  const previous=globalThis.fetch
  const source='A empresa lançou uma atualização do serviço para clientes no Brasil. O recurso estará disponível gradualmente para contas elegíveis. A versão inicial não inclui integração com sistemas antigos. '.repeat(10)
  globalThis.fetch=async()=>new Response(articleSource(source),{headers:{'content-type':'text/html'}})
  const facts=[
    {claim:'A empresa lançou uma atualização do serviço para clientes no Brasil.',evidence:'A empresa lançou uma atualização do serviço para clientes no Brasil.'},
    {claim:'O recurso será liberado gradualmente para contas elegíveis.',evidence:'O recurso estará disponível gradualmente para contas elegíveis.'},
    {claim:'A versão inicial não inclui integração com sistemas antigos.',evidence:'A versão inicial não inclui integração com sistemas antigos.'},
  ]
  const paragraph='Uma atualização do serviço foi anunciada para clientes brasileiros, mas o acesso ocorrerá de forma gradual. A liberação depende de elegibilidade, conforme informado pela empresa. '
  const paragraphs=[paragraph+' A atualização está direcionada a contas que atendam às condições de acesso.',paragraph+' A versão inicial não traz integração com sistemas antigos.']
  let calls=0
  const ai={run:async()=>({response:++calls===1?{facts}:calls===2?{paragraphs}:{supported:true,unsupported:[]}})}
  try{
    const body=await createOriginalReport(ai,{title:'Empresa atualiza serviço',excerpt:'A empresa anunciou mudanças.',source_name:'Fonte de teste',source_url:'https://example.com/artigo'})
    assert.equal(calls,3)
    assert.equal(body.split('\n\n').length,2)
    assert.ok(body.includes('versão inicial'))
  }finally{globalThis.fetch=previous}
})

test('recusa uma cobertura com afirmação sem suporte mesmo após a redação',async()=>{
  const previous=globalThis.fetch
  const source='A empresa lançou uma atualização do serviço para clientes no Brasil. O recurso estará disponível gradualmente para contas elegíveis. A versão inicial não inclui integração com sistemas antigos. '.repeat(10)
  globalThis.fetch=async()=>new Response(articleSource(source),{headers:{'content-type':'text/html'}})
  const facts=[
    {claim:'A empresa lançou uma atualização do serviço para clientes no Brasil.',evidence:'A empresa lançou uma atualização do serviço para clientes no Brasil.'},
    {claim:'O recurso será liberado gradualmente para contas elegíveis.',evidence:'O recurso estará disponível gradualmente para contas elegíveis.'},
    {claim:'A versão inicial não inclui integração com sistemas antigos.',evidence:'A versão inicial não inclui integração com sistemas antigos.'},
  ]
  const invented='A empresa planeja investir em novas integrações no próximo ano, segundo informações atribuídas a seus representantes. Essa decisão deve ampliar o acesso a sistemas antigos e acelerar os planos de expansão da plataforma. '
  const paragraphs=[invented+invented,invented+invented]
  let calls=0
  const ai={run:async()=>({response:++calls===1?{facts}:calls===2?{paragraphs}:{supported:false,unsupported:['Plano de novas integrações não aparece na fonte.']}})}
  try{
    await assert.rejects(createOriginalReport(ai,{title:'Empresa atualiza serviço',excerpt:'A empresa anunciou mudanças.',source_name:'Fonte de teste',source_url:'https://example.com/artigo'}),/sem suporte/)
    assert.equal(calls,3)
  }finally{globalThis.fetch=previous}
})

test('tenta nova redação quando o rascunho repete frases da fonte',async()=>{
  const previous=globalThis.fetch
  const source='A empresa anunciou uma nova parceria para incluir notícias no assistente virtual e responder perguntas dos usuários com informações de veículos participantes. '.repeat(12)
  globalThis.fetch=async()=>new Response(articleSource(source),{headers:{'content-type':'text/html'}})
  const facts=Array.from({length:3},()=>({claim:'A empresa anunciou uma parceria para incluir notícias no assistente virtual.',evidence:'A empresa anunciou uma nova parceria para incluir notícias no assistente virtual'}))
  const revised='Uma parceria foi anunciada para integrar informações jornalísticas a um assistente virtual. A iniciativa envolve publicações participantes e busca responder às perguntas feitas por usuários. '
  let calls=0
  const ai={run:async()=>({response:++calls===1?{facts}:calls===2?{paragraphs:[source,source]}:calls===3?{paragraphs:[revised.repeat(2),revised.repeat(2)]}:{supported:true,unsupported:[]}})}
  try{
    const body=await createOriginalReport(ai,{title:'Parceria para notícias em assistente virtual',excerpt:'Uma parceria foi anunciada.',source_name:'Fonte de teste',source_url:'https://example.com/artigo'})
    assert.equal(calls,4)
    assert.ok(body.startsWith('Uma parceria foi anunciada'))
  }finally{globalThis.fetch=previous}
})
