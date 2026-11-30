import fs from 'node:fs'
import { franc } from 'franc-min'
import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'

const bundle = await build({entryPoints: [fileURLToPath(new URL('../worker/editorial.ts', import.meta.url))],
  bundle: true, platform: 'node', format: 'esm', write: false})
const {isPublishablePortuguese, isReadableTranslation} = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)

const file = process.argv[2]
if (!file) throw new Error('Informe o caminho do JSON exportado do D1.')
const data = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))[0].results
const portuguese = data.filter(row => row.language === 'pt')
const nonPortuguese = portuguese.map(row => ({row, language: franc(`${row.title}. ${row.excerpt}`, {minLength: 40})}))
  .filter(({language}) => language !== 'por')
const translated = data.filter(row => row.language === 'en')
const translationsOutsidePortuguese = translated.map(row => ({row, language: franc(`${row.title_pt}. ${row.excerpt_pt}`, {minLength: 40})}))
  .filter(({language}) => language !== 'por')
const broken = portuguese.filter(row => /\b(?:c mera|lan ar|n o|v deo|informa es|seguran a|c digo|a o|est o|ter a)\b/i.test(row.excerpt))
const rejected = portuguese.filter(row => !isPublishablePortuguese(row.title, row.excerpt, row.source_name))
const translationFailures = translated.filter(row => !isReadableTranslation(row.title_pt, row.excerpt_pt))
const englishTitles = portuguese.filter(row => franc(row.title, {minLength: 12}) === 'eng')
const brokenBySource = {}
for (const row of broken) brokenBySource[row.source_name] = (brokenBySource[row.source_name] ?? 0) + 1
console.log(JSON.stringify({total: data.length, portuguese: portuguese.length, nonPortuguese: nonPortuguese.length,
  translated: translated.length, translationsOutsidePortuguese: translationsOutsidePortuguese.length,
  brokenExcerpts: broken.length, brokenBySource,
  rejected: rejected.length, translationFailures: translationFailures.length, englishTitles: englishTitles.length}, null, 2))
for (const row of rejected) console.log('REJECT', row.id, row.source_name, row.title)
for (const row of englishTitles.slice(0, 30)) console.log('TITLE-ENG', row.id, row.source_name, row.title)
for (const {row, language} of nonPortuguese.slice(0, 25)) console.log('FOREIGN', language, row.id, row.source_name, row.title)
for (const {row, language} of translationsOutsidePortuguese.slice(0, 25)) console.log('TRANSLATION', language, row.id, row.title_pt)
