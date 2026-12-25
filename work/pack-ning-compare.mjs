import fs from 'node:fs'
import path from 'node:path'

const originals = process.argv[2]
const encode = file => fs.readFileSync(file).toString('base64')
const conceptNames = ['烟柳初晴','柳下回眸','白鹿引路','御剑入云','云门听钟','夜归烟柳']
const gallery = conceptNames.map((name, index) => {
  const file = index === 0 ? 'outputs/烟柳初晴·MJ原画.png' : path.join(originals, name + '.png')
  return '<img hidden alt="' + name + '" src="data:image/png;base64,' + encode(file) + '">'
}).join('\n')
const files = {
  BASE_PLATE:'surfPrevAB',
  NEW_PLATE:'surfNewAB',
  BASE_DETAIL:'surfPrevCD',
  NEW_DETAIL:'surfNewCD'
}
let html = fs.readFileSync('work/ning-compare.html','utf8')
for (const [key, name] of Object.entries(files)) {
  html = html.replace(key, () => encode('work/ride/' + name + '.jpg'))
}
const page = html.replace('CONCEPT_IMAGES', () => gallery)
fs.writeFileSync('outputs/烟柳·凝光对照.html', page)
console.log('12 views,', conceptNames.length, 'concepts,', (Buffer.byteLength(page) / 1048576).toFixed(2), 'MB')
