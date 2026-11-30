import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const bundle = await build({entryPoints: [path.join(root, 'worker/translation.ts')], bundle: true,
  platform: 'node', format: 'esm', write: false})
const {translateEnglish} = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)

test('revisão editorial devolve título e resumo em português', async () => {
  const calls = []
  const ai = {run: async (model, input) => {
    calls.push({model, input})
    return {response: {title_pt: 'Nova ferramenta de segurança chega ao mercado',
      excerpt_pt: 'A empresa apresentou recursos para proteger os dados de clientes.'}}
  }}
  const result = await translateEnglish(ai, 'New security tool launches',
    'The company introduced tools to protect customer data. The post New security tool launches appeared first on The Blog .')
  assert.equal(result.title_pt, 'Nova ferramenta de segurança chega ao mercado')
  assert.equal(calls.length, 1)
  assert.doesNotMatch(calls[0].input.messages[1].content, /appeared first on/)
})

test('tradução direta serve de reserva quando a revisão falha', async () => {
  const ai = {run: async (model, input) => model.includes('llama')
    ? {response: 'resposta inválida'}
    : {translated_text: input.text.includes('security') ? 'Nova ferramenta de segurança chega ao mercado'
      : 'A empresa apresentou recursos para proteger os dados de clientes.'}}
  const result = await translateEnglish(ai, 'New security tool launches', 'The company introduced tools to protect customer data.')
  assert.equal(result.excerpt_pt, 'A empresa apresentou recursos para proteger os dados de clientes.')
})
