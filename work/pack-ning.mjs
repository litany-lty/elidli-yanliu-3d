import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {inputs} from './game/ningguang.mjs'

const root=fileURLToPath(new URL('.',import.meta.url))
const folder=path.join(root,'release','烟柳·凝光')
fs.mkdirSync(folder,{recursive:true})
const files=inputs.filter(name=> !name.startsWith('node_modules/'))
for(const name of [...files,'art/meshoptimizer-LICENSE.md','index.html']){
  if(path.isAbsolute(name)||name.startsWith('..'))throw Error(name)
  const target=path.join(folder,name)
  fs.mkdirSync(path.dirname(target),{recursive:true})
  fs.copyFileSync(name,target)
}
fs.copyFileSync('烟柳·凝光.html',path.resolve(root,'..','outputs','烟柳·凝光.html'))
const script=fs.readFileSync('ningguang.mjs','utf8')
  .replace('  metafile:true,\n','')
  .split('export const inputs=')[0]
fs.writeFileSync(path.join(folder,'build.mjs'),script)
const version=name=>JSON.parse(fs.readFileSync('node_modules/'+name+'/package.json')).version
const manifest={
  name:'yanliu-ningguang',private:true,type:'module',
  scripts:{build:'node build.mjs',preview:'node build.mjs --preview'},
  dependencies:{three:version('three')},
  devDependencies:{esbuild:version('esbuild')}
}
fs.writeFileSync(path.join(folder,'package.json'),JSON.stringify(manifest,null,2)+'\n')
console.log('Source package includes',files.length,'bundled inputs',files.filter(name=>name.endsWith('.bin')))
