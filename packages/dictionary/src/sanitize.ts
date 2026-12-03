/**
 * Turns an imported article's HTML into a small safe subset. Nothing from the input is copied
 * through: the output is rebuilt from allowed tag names, allowed attributes and escaped text, so
 * there are no scripts, styles, event handlers or addresses that load anything.
 *
 * Links between entries become `<a data-word>`, local pictures `<img data-res>` and sounds
 * `<a data-sound>`; the app resolves those inside the dictionary.
 */

const ALLOWED = new Set(
  (
    'a abbr b bdi bdo big blockquote br caption center cite code col colgroup dd del dfn div dl ' +
    'dt em figcaption figure font h1 h2 h3 h4 h5 h6 hr i img ins kbd li mark ol p pre q rp rt ' +
    'ruby s samp section small span strike strong sub sup table tbody td tfoot th thead tr tt u ' +
    'ul var'
  ).split(' '),
)
const VOID = new Set(['br', 'hr', 'img', 'col'])
/** Elements whose content is not text to show. */
const DROPPED = new Set(
  (
    'applet audio canvas embed frame frameset head iframe math noscript object script select ' +
    'style svg template textarea title video'
  ).split(' '),
)
const MAX_DEPTH = 100

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
}

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, body: string) => {
    if (body[0] !== '#') return ENTITIES[body.toLowerCase()] ?? all
    const hex = body[1]?.toLowerCase() === 'x'
    const code = Number.parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10)
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ''
  })
}

const escapeAttribute = (text: string): string =>
  text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

const escapeText = (text: string): string =>
  text
    .replace(/&(?!(?:#\d+|#x[0-9a-f]+|[a-z][a-z0-9]*);)/gi, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')

export const escapeHtml = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** The name a bundled file is stored and asked for under; null for anything that is not local. */
export function resourceName(address: string): string | null {
  const text = address.trim().replace(/\\/g, '/')
  if (!text || text.startsWith('//')) return null
  const local = text.replace(/^(?:file|sound|res|img):\/\//i, '')
  if (/^[a-z][a-z0-9+.-]*:/i.test(local)) return null
  const parts = local
    .split(/[?#]/)[0]!
    .split('/')
    .filter((p) => p && p !== '.')
  if (!parts.length || parts.includes('..')) return null
  return parts.join('/').toLowerCase()
}

function safeDecode(text: string): string {
  try {
    return decodeURIComponent(text)
  } catch {
    return text
  }
}

function linkAttributes(href: string): string {
  const target = href.trim()
  const entry = /^(?:entry|bword|gdlookup):\/\/(?:localhost\/)?([^#]*)/i.exec(target)
  if (entry) return wordLink(entry[1]!)
  if (/^sound:\/\//i.test(target)) {
    const name = resourceName(target)
    return name ? ` data-sound="${escapeAttribute(name)}"` : ''
  }
  // Anything with a scheme or an anchor goes nowhere; a bare word is a link to that entry.
  if (!target || /^(?:[a-z][a-z0-9+.-]*:|#|\/\/)/i.test(target)) return ''
  return wordLink(target.split('#')[0]!)
}

function wordLink(raw: string): string {
  const word = safeDecode(raw).replace(/\/+$/, '').trim()
  return word ? ` data-word="${escapeAttribute(word)}"` : ''
}

function attributes(tag: string, raw: [string, string][]): string | null {
  let out = ''
  const seen = new Set<string>()
  for (const [name, encoded] of raw) {
    if (seen.has(name)) continue
    seen.add(name)
    const value = decodeEntities(encoded)
    if (name === 'class' || name === 'lang' || name === 'title')
      out += ` ${name}="${escapeAttribute(value.slice(0, 200))}"`
    else if (name === 'dir' && /^(ltr|rtl|auto)$/i.test(value))
      out += ` dir="${value.toLowerCase()}"`
    else if ((name === 'colspan' || name === 'rowspan') && /^\d{1,3}$/.test(value))
      out += ` ${name}="${value}"`
    else if (name === 'color' && tag === 'font' && /^#?[a-z0-9]{1,20}$/i.test(value))
      out += ` color="${value}"`
    else if (name === 'href' && tag === 'a') out += linkAttributes(value)
    else if (name === 'alt' && tag === 'img')
      out += ` alt="${escapeAttribute(value.slice(0, 200))}"`
  }
  if (tag !== 'img') return out
  const src = decodeEntities(raw.find(([name]) => name === 'src')?.[1] ?? '').trim()
  if (/^data:image\/(?:png|jpeg|gif|webp);base64,[a-z0-9+/=\s]+$/i.test(src))
    return `${out} src="${src.replace(/\s/g, '')}"`
  const local = resourceName(safeDecode(src))
  // A picture with nowhere local to come from is dropped altogether.
  return local ? `${out} data-res="${escapeAttribute(local)}"` : null
}

interface Tag {
  name: string
  closing: boolean
  attributes: [string, string][]
  end: number
}

function readTag(html: string, at: number): Tag | null {
  const head = /<(\/?)([a-zA-Z][a-zA-Z0-9:_-]*)/y
  head.lastIndex = at
  const start = head.exec(html)
  if (!start) return null
  const attribute = /[\s/]*(?:(>)|([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?)/y
  attribute.lastIndex = head.lastIndex
  const found: [string, string][] = []
  for (;;) {
    const m = attribute.exec(html)
    if (!m) return null
    if (m[1])
      return {
        name: start[2]!.toLowerCase(),
        closing: start[1] === '/',
        attributes: found,
        end: attribute.lastIndex,
      }
    found.push([m[2]!.toLowerCase(), m[3] ?? m[4] ?? m[5] ?? ''])
  }
}

export function sanitizeHtml(html: string): string {
  let out = ''
  const open: string[] = []
  let at = 0
  while (at < html.length) {
    const next = html.indexOf('<', at)
    if (next < 0) break
    out += escapeText(html.slice(at, next))
    at = next
    if (html.startsWith('<!--', at)) {
      const end = html.indexOf('-->', at + 4)
      at = end < 0 ? html.length : end + 3
      continue
    }
    if (html[at + 1] === '!' || html[at + 1] === '?') {
      const end = html.indexOf('>', at)
      at = end < 0 ? html.length : end + 1
      continue
    }
    const tag = readTag(html, at)
    if (!tag) {
      out += '&lt;'
      at++
      continue
    }
    at = tag.end
    if (DROPPED.has(tag.name)) {
      if (tag.closing || html[at - 2] === '/') continue
      const close = new RegExp(`</${tag.name}(?=[\\s/>])[^>]*>`, 'ig')
      close.lastIndex = at
      // `head` often has no closing tag in dictionary files: drop only the tag itself.
      at = close.exec(html) ? close.lastIndex : tag.name === 'head' ? at : html.length
      continue
    }
    if (!ALLOWED.has(tag.name)) continue
    if (tag.closing) {
      const index = open.lastIndexOf(tag.name)
      if (index < 0) continue
      while (open.length > index) out += `</${open.pop()!}>`
      continue
    }
    if (!VOID.has(tag.name) && open.length >= MAX_DEPTH) continue
    const attrs = attributes(tag.name, tag.attributes)
    if (attrs === null) continue
    out += `<${tag.name}${attrs}>`
    if (!VOID.has(tag.name)) open.push(tag.name)
  }
  out += escapeText(html.slice(at))
  while (open.length) out += `</${open.pop()!}>`
  return out
}

/**
 * A dictionary's style sheet without anything that fetches or runs: no imports, no addresses
 * except inline images, no `expression`. It is applied inside the entry's own shadow root.
 */
export function sanitizeCss(css: string): string {
  const plain = css
    .replace(/\/\*[\s\S]*?(?:\*\/|$)/g, ' ')
    // Escapes can spell any keyword, so none survive.
    .replace(/\\/g, '')
  return (
    plain
      .replace(/@(?:import|namespace|charset)[^;{}]*;?/gi, '')
      .replace(/url\s*\(\s*(?!['"]?data:image\/)[^)]*\)?/gi, 'none')
      .replace(/(?:image-set|expression|-moz-binding|behavior)\s*[(:][^;}]*/gi, '')
      .replace(/<\/?style/gi, '')
      // The sheet styles the article, never the element that holds it.
      .replace(/:host(-context)?/gi, ':not(*)')
  )
}
