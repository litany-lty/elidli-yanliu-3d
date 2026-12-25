import {build} from 'esbuild'
import fs from 'node:fs'
import {fileURLToPath} from 'node:url'

process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const preview=process.argv.includes('--preview')
const result=await build({
  absWorkingDir:process.cwd(),
  entryPoints:['game.js'],
  bundle:true,
  format:'iife',
  write:false,
  metafile:true,
  define:{__PREVIEW__:String(preview)},
  minify:!preview,
  legalComments:'inline',
  loader:{'.webp':'dataurl','.jpg':'dataurl','.png':'dataurl','.mp3':'binary','.bin':'binary'}
})
const license=fs.readFileSync('node_modules/three/LICENSE','utf8')+'\n'+fs.readFileSync('art/meshoptimizer-LICENSE.md','utf8')
const template=fs.readFileSync('index.html','utf8').replace('<title>烟柳 · 山水行</title>','<title>烟柳 · 雨霁</title>')
const script=result.outputFiles[0].text.replaceAll('</script','<\\/script')
const page=template.replace('/* BUNDLE */',()=> '/*\n'+license+'\n*/\n'+script)
const dest=preview?'preview.html':'烟柳·雨霁.html'
fs.writeFileSync(dest,page)
console.log(dest,(Buffer.byteLength(page)/1048576).toFixed(2)+' MB')
export const inputs=Object.keys(result.metafile.inputs)
