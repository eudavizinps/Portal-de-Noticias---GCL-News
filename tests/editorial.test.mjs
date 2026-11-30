import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const bundle = await build({
  entryPoints: [path.join(root, 'worker/editorial.ts')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
})
const editorial = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)

test('decodifica entidades HTML duplicadas sem perder acentos', () => {
  assert.equal(editorial.cleanText('c&amp;acirc;mera e grava&amp;ccedil;&amp;atilde;o'), 'câmera e gravação')
  assert.equal(editorial.cleanText('seguran&ccedil;a &amp; privacidade'), 'segurança & privacidade')
})

test('remove atribuição automática e repetição do título no resumo', () => {
  assert.equal(editorial.cleanExcerpt('Resumo claro. O post Título apareceu primeiro em Olhar Digital .', 'Título'), 'Resumo claro.')
  assert.equal(editorial.cleanExcerpt('Título A notícia foi publicada hoje.', 'Título'), 'A notícia foi publicada hoje.')
  assert.equal(editorial.cleanExcerpt('The tool now supports teams. Another sentence was cut… The post Example appeared first on The Blog .', 'Example'), 'The tool now supports teams.')
  assert.equal(editorial.cleanExcerpt('O celular recebeu desconto hoje Cyber Monday: oferta de celular', 'Cyber Monday: oferta de celular'), 'O celular recebeu desconto hoje.')
})

test('bloqueia anúncios estrangeiros e preserva matérias em português', () => {
  assert.equal(editorial.isPublishablePortuguese('BetBoom App: Übersicht der Einzahlung für österreichische Spieler',
    'Dein ultimativer Praxis-Guide für Österreich', 'MIT Technology Review Brasil'), false)
  assert.equal(editorial.isPublishablePortuguese('Zooma скачать: инструкция для игроков',
    'Как установить приложение и получить бонус', 'MIT Technology Review Brasil'), false)
  assert.equal(editorial.isPublishablePortuguese('Faculdades de Inteligência Artificial se multiplicam',
    'Novas instituições oferecem cursos e ampliam a formação em tecnologia no Brasil.', 'MIT Technology Review Brasil'), true)
})

test('não libera tradução que permaneceu em outro idioma', () => {
  assert.equal(editorial.isReadableTranslation('Die neue Software ist verfügbar', 'Das Unternehmen beschreibt neue Funktionen.'), false)
  assert.equal(editorial.isReadableTranslation('Nova ferramenta de segurança chega ao mercado',
    'A empresa apresentou recursos para proteger dados de clientes.'), true)
})
