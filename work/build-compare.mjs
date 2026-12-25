import fs from 'node:fs'
const jpeg=name=>fs.readFileSync('work/ride/'+name+'.jpg').toString('base64')
const html=fs.readFileSync('work/compare.html','utf8')
  .replace('BASE_PLATE',()=>jpeg('baseAB'))
  .replace('NEW_PLATE',()=>jpeg('fineAB'))
fs.writeFileSync('outputs/烟柳·画质对照.html',html)
