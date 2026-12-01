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

test('usa os parágrafos da página quando não há dados estruturados nem article',()=>{
  const text='A empresa detalhou a atualização e explicou como será a liberação para os clientes. '.repeat(3).trim()
  assert.equal(extractArticleText(`<nav><p>${text}</p></nav><div>${`<p>${text}</p>`.repeat(4)}</div>`),Array(4).fill(text).join(' '))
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

const source='A empresa lançou uma atualização do serviço para clientes no Brasil. O recurso estará disponível gradualmente para contas elegíveis. A versão inicial não inclui integração com sistemas antigos. '.repeat(10)
const good=Array(3).fill('Uma atualização do serviço foi anunciada para o público brasileiro, com acesso liberado aos poucos para quem atende aos critérios. A primeira edição ainda não se conecta a plataformas antigas.')
const article={title:'Empresa atualiza serviço',excerpt:'A empresa anunciou mudanças.',source_name:'Fonte de teste',source_url:'https://example.com/artigo'}

async function run(drafts){
  const previous=globalThis.fetch
  globalThis.fetch=async()=>new Response(articleSource(source),{headers:{'content-type':'text/html'}})
  let calls=0
  const ai={run:async()=>({response:{paragraphs:drafts[calls++]}})}
  try{return {body:await createOriginalReport(ai,article),calls}}finally{globalThis.fetch=previous}
}

test('gera o resumo com uma única chamada',async()=>{
  const {body,calls}=await run([good])
  assert.equal(calls,1)
  assert.equal(body.split('\n\n').length,3)
})

test('tenta nova redação quando o rascunho copia a fonte',async()=>{
  const {calls}=await run([[source,source],good])
  assert.equal(calls,2)
})

test('recusa números que não estão na fonte',async()=>{
  const invented=good.map(p=>p+' O plano custa 99 reais.')
  await assert.rejects(run([invented,invented]),/números ausentes/)
})
