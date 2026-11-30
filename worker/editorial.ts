import { franc } from 'franc-min'

// Some RSS feeds escape HTML entities twice. Decode only known entities so that
// unknown input remains visible instead of silently deleting letters.
const latinNames = `Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml`.split(' ')
const entities = new Map(latinNames.map((name, index) => [name, String.fromCodePoint(0xc0 + index)]))
for (const [name, value] of Object.entries({
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  mdash: '—', ndash: '–', hellip: '…', rsquo: '’', lsquo: '‘',
  rdquo: '”', ldquo: '“', bull: '•', euro: '€', trade: '™',
})) entities.set(name, value)

export function decodeEntities(text: string): string {
  let result = text
  for (let pass = 0; pass < 2; pass++) {
    const next = result.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]+);/gi, (raw, entity: string) => {
      if (entity[0] !== '#') return entities.get(entity) ?? raw
      const hex = entity[1]?.toLowerCase() === 'x'
      const code = Number.parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10)
      return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff)
        ? String.fromCodePoint(code) : raw
    })
    if (next === result) break
    result = next
  }
  return result
}

export function cleanText(value: unknown): string {
  return decodeEntities(String(value ?? ''))
    .replace(/<!\[CDATA\[|\]\]>/g, '')
    .replace(/<\/?(?:p|div|br|li|h\d)[^>]*>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
}

export function cleanExcerpt(value: unknown, title: string): string {
  let text = cleanText(value)
    .replace(/\s+(?:O post|The post)\s+.+?\s+(?:apareceu primeiro em|appeared first on)\s+.+$/i, '')
    .replace(/\s*\[\s*…?\s*\]\s*$/g, '')
    .trim()
  if (text.toLocaleLowerCase('pt-BR').startsWith(title.toLocaleLowerCase('pt-BR'))) {
    text = text.slice(title.length).replace(/^[\s:–—-]+/, '')
  }
  if (text.length > title.length + 30 && text.toLocaleLowerCase('pt-BR').endsWith(` ${title}`.toLocaleLowerCase('pt-BR'))) {
    text = text.slice(0, -title.length).trim()
    if (text && !/[.!?…]$/.test(text)) text += '.'
  }
  if (/(?:\.{2,}|…)\s*$/.test(text)) {
    text = text.replace(/(?:\.{2,}|…)\s*$/, '').trim()
    const lastSentence = Math.max(text.lastIndexOf('. '), text.lastIndexOf('? '), text.lastIndexOf('! '))
    if (lastSentence >= 20) text = text.slice(0, lastSentence + 1).trim()
    else text += '…'
  }
  if (text.length <= 480) return text
  const end = text.slice(0, 480)
  const sentence = Math.max(end.lastIndexOf('. '), end.lastIndexOf('? '), end.lastIndexOf('! '))
  if (sentence >= 100) return end.slice(0, sentence + 1).trim()
  return end.slice(0, end.lastIndexOf(' ')).trim() + '…'
}

const portugueseWords = new Set('a ao aos as com como da das de do dos e em entre essa esse esta este foi mais na nas não no nos o os ou para pela pelo por que se sem seu sua um uma'.split(' '))
const foreignTitleWords = /\b(?:and|browser|casino|download|for|guide|how|official|players|review|the|versus|website|with|your|und|für|der|die|das)\b/i
const gamblingAd = /\b(?:betboom|betmode|bitguruz|fortunejack|ladbrokes|zooma|casino|bookmaker)\b/i

export function isPublishablePortuguese(title: string, excerpt: string, source: string): boolean {
  if (source === 'MIT Technology Review Brasil' && gamblingAd.test(title)) return false
  if (/[\u0400-\u04ff]/u.test(title)) return false
  const words = title.toLocaleLowerCase('pt-BR').match(/\p{L}+/gu) ?? []
  const portugueseInTitle = words.filter(word => portugueseWords.has(word)).length
  if (words.length >= 4 && portugueseInTitle === 0 && foreignTitleWords.test(title)) return false
  const language = franc(`${title}. ${excerpt}`, {minLength: 40})
  if (language !== 'por' && language !== 'spa' && portugueseInTitle === 0) return false
  return true
}

export function isReadableTranslation(title: string, excerpt: string): boolean {
  if (!title.trim() || !excerpt.trim() || /[\u0400-\u04ff]/u.test(`${title} ${excerpt}`)) return false
  const language = franc(`${title}. ${excerpt}`, {minLength: 40})
  if (language === 'eng' || language === 'deu' || language === 'rus' || language === 'pol') {
    const words = `${title} ${excerpt}`.toLocaleLowerCase('pt-BR').match(/\p{L}+/gu) ?? []
    return words.filter(word => portugueseWords.has(word)).length >= 3
  }
  return true
}
