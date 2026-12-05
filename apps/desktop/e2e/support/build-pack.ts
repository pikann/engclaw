// @ts-expect-error Run by Bun, whose SQLite needs no native module.
import { Database } from 'bun:sqlite'
import { createSourceWriter } from '../../../../packages/dictionary/src'

const [output, version, definition, word = 'water'] = process.argv.slice(2) as [
  string,
  string,
  string,
  string?,
]
const db = new Database(output)
const writer = createSourceWriter(db, {
  name: 'English – Vietnamese',
  origin: 'pack',
  learningLanguage: 'en',
  targetLanguage: 'vi',
  source: 'test',
  license: 'CC BY-SA 4.0',
  attribution: 'test',
  url: '',
  version,
  contentFormat: 'senses',
})
writer.add({ word, content: [{ pos: 'n', definition }] })
writer.finish()
db.close()
