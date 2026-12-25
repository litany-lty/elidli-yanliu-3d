import {build} from 'esbuild'
import fs from 'node:fs'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const preview=process.argv.includes('--preview')
const edition=process.argv.includes('--youlin') ? '游鳞'
  : process.argv.includes('--jiangnan') ? '游鳞'
  : process.argv.includes('--ningmou') ? '凝眸'
  : process.argv.includes('--lingxi') ? '灵犀'
  : process.argv.includes('--aurum') ? '臻华'
  : process.argv.includes('--flow') ? '行云'
  : process.argv.includes('--crafted') ? '精工' : process.argv.includes('--moonwalk') ? '渡月' : null
const result = await build({
  absWorkingDir:process.cwd(),
  plugins:[{name:'baseline',setup(mod){
    mod.onLoad({filter:/[.]js$/}, ({path})=>{
      const name=path.slice(process.cwd().length+1)
      if(!name.includes('/')&&fs.existsSync('../baseline/'+name))return {contents:fs.readFileSync('../baseline/'+name,'utf8'),resolveDir:process.cwd(),loader:'js'}
    })
  }}],
  entryPoints:['game.js'],bundle:true,format:'iife',write:false,
  define:{__PREVIEW__:String(preview)},
  minify:!preview,legalComments:'inline',loader:{'.webp':'dataurl','.jpg':'dataurl','.png':'dataurl','.mp3':'binary','.bin':'binary'}
})
const license=fs.readFileSync('node_modules/three/LICENSE','utf8')+'\n'+fs.readFileSync('art/meshoptimizer-LICENSE.md','utf8')
const template=fs.readFileSync('index.html','utf8')
const html=edition ? template.replace('<title>烟柳 · 山水行</title>',`<title>烟柳 · ${edition}</title>`) : template
const page=html.replace('/* BUNDLE */',()=>
  '/*\n'+license+'\n*/\n'+result.outputFiles[0].text.replaceAll('</script','<\\/script'))
const dest=edition ? `../../outputs/烟柳·${edition}.html`
  : process.argv.includes('--landscape') ? '../../outputs/烟柳·山水行.html'
  : process.argv.includes('--market') ? '../../outputs/烟柳·人间早市.html'
  : preview ? '../demo/index.html' : '../demo/烟柳.html'
console.log('same game',page.replace('烟柳 · 山水行','烟柳 · 游鳞')===fs.readFileSync('/Users/litany/Documents/Codex/2026-12-12/w-k/outputs/烟柳·游鳞.html','utf8'),page.length)