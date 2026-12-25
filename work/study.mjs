import {build} from './game/node_modules/esbuild/lib/main.js'
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'

const root = path.dirname(fileURLToPath(import.meta.url))
const source = path.join(root,'game')
const before = process.argv.includes('before')
const original = path.join(root,'release','烟柳·初晴')
const read = name => fs.readFileSync(path.join(source,name),'utf8')
const scene = fs.readFileSync(path.join(before?original:source,'game.js'),'utf8')
const sourceEnd = scene.indexOf('  let last=')
const epilogue = scene.slice(scene.indexOf('\n}\nstart().catch')).replace('console.error(error)', "report('error '+error.message+' '+error.stack)")
const program = scene.slice(0,sourceEnd).replace("powerPreference:'high-performance'","powerPreference:'high-performance',preserveDrawingBuffer:true") +
  read('../views.js') + epilogue
const variants = {
  name:'reference',
  setup(b){
    b.onLoad({filter:/\.js$/},args=>{
      const name=path.relative(source,args.path)
      const baseFile=path.join(original,name)
      if(!name.includes('/') && fs.existsSync(baseFile)){
        return {contents:fs.readFileSync(baseFile,'utf8'),resolveDir:source,loader:'js'}
      }
    })
  }
}
const result=await build({stdin:{contents:program,resolveDir:source},bundle:true,format:'iife',write:false,
  minify:true,define:{__PREVIEW__:'false'},plugins:before?[variants]:[],
  loader:{'.webp':'dataurl','.jpg':'dataurl','.png':'dataurl','.mp3':'binary','.bin':'binary'}})
const page=read('index.html').replace('/* BUNDLE */',()=>result.outputFiles[0].text.replaceAll('</script','<\\/script'))
  .replace('<script>', '<script>const report = value => window.webkit.messageHandlers.render.postMessage(value); addEventListener("error",e=>report("error "+e.message));addEventListener("unhandledrejection",e=>report("error "+e.reason));')
fs.writeFileSync(path.join(root,'ride','native.html'),page)
console.log(before?'source reference':'candidate',page.length)
