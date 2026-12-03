import { describe, expect, it } from 'vitest'
import { resourceName, sanitizeCss, sanitizeHtml } from './sanitize'

describe('sanitizeHtml', () => {
  it('keeps simple formatting and closes what was left open', () => {
    expect(sanitizeHtml('<div class="a"><B>bold <i>both</div> after')).toBe(
      '<div class="a"><b>bold <i>both</i></b></div> after',
    )
  })

  it.each([
    '<script>alert(1)</script>',
    '<SCRIPT src=//x.test/a.js></SCRIPT>',
    '<style>@import "http://x.test"</style>',
    '<iframe src="http://x.test"></iframe>',
    '<object data="x"></object>',
    '<svg><script>alert(1)</script></svg>',
    '<link rel="stylesheet" href="http://x.test/a.css">',
    '<meta http-equiv="refresh" content="0;url=http://x.test">',
    '<base href="http://x.test/">',
    '<form action="http://x.test"><input name="a"></form>',
    '<img src="http://x.test/track.png">',
    '<img src="//x.test/track.png">',
    '<video poster="http://x.test/p.png"></video>',
  ])('removes %s', (input) => {
    expect(sanitizeHtml(`a${input}b`)).toBe('ab')
  })

  it('drops event handlers, styles and script addresses', () => {
    expect(
      sanitizeHtml(
        '<a href="javascript:alert(1)" onclick="x()" style="background:url(//x)">go</a>',
      ),
    ).toBe('<a>go</a>')
    expect(sanitizeHtml('<a href="https://x.test">site</a>')).toBe('<a>site</a>')
    expect(sanitizeHtml('<p onmouseover=alert(1) id=x>t</p>')).toBe('<p>t</p>')
  })

  it('never lets text or attribute values become markup', () => {
    expect(sanitizeHtml('<b title="&quot;><script>x</script>">t</b>')).toBe(
      '<b title="&#34;&#62;&#60;script&#62;x&#60;/script&#62;">t</b>',
    )
    expect(sanitizeHtml('1 < 2 > 0 & &amp; <<b>x')).toBe('1 &lt; 2 &gt; 0 &amp; &amp; &lt;<b>x</b>')
    expect(sanitizeHtml('<img src=x onerror=alert(1)//')).not.toContain('<img')
    expect(sanitizeHtml('<!--<script>--><p>ok</p>')).toBe('<p>ok</p>')
  })

  it('turns entry links, sounds and local pictures into references', () => {
    expect(sanitizeHtml('<a href="entry://ice%20cream#2">see</a>')).toBe(
      '<a data-word="ice cream">see</a>',
    )
    expect(sanitizeHtml('<a href="bword://cat">cat</a>')).toBe('<a data-word="cat">cat</a>')
    expect(sanitizeHtml('<a href="sound://uk\\Cat.mp3">play</a>')).toBe(
      '<a data-sound="uk/cat.mp3">play</a>',
    )
    expect(sanitizeHtml('<img src="/img/A.png" width=10>')).toBe('<img data-res="img/a.png">')
    expect(sanitizeHtml('<img src="data:image/png;base64,AAAA">')).toBe(
      '<img src="data:image/png;base64,AAAA">',
    )
    expect(sanitizeHtml('<img src="data:text/html;base64,AAAA">')).toBe('')
  })

  it('bounds nesting', () => {
    expect(sanitizeHtml('<div>'.repeat(5000)).length).toBeLessThan(2000)
  })

  it('refuses names that climb out of the dictionary', () => {
    expect(resourceName('../../etc/passwd')).toBeNull()
    expect(resourceName('http://x.test/a.png')).toBeNull()
    expect(resourceName('\\a\\B.png')).toBe('a/b.png')
  })
})

describe('sanitizeCss', () => {
  it('removes everything that fetches or runs', () => {
    const css = sanitizeCss(
      '@import "http://x.test/a.css"; a{background:u\\72l(http://x.test);color:red} ' +
        'b{background:URL( "//x.test/y" )} c{width:expression(alert(1))} ' +
        'd{background:image-set("http://x.test/z" 1x)} /* url(http://x) */ </style>',
    )
    expect(css).not.toMatch(/@import|x\.test\/(?:y|z)|expression|<\/style|url\s*\(\s*["']?http/i)
    expect(css).toContain('color:red')
    expect(sanitizeCss(':host{position:fixed} :HOST-CONTEXT(.dark) a{}')).not.toMatch(/:host/i)
    expect(sanitizeCss('a{background:url(data:image/png;base64,AA)}')).toContain('data:image/png')
  })
})
