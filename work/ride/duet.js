(() => {
  const msg = window.webkit.messageHandlers
  const report = text => msg.render.postMessage(text)
  const delay = ms => msg.pace.postMessage(ms)
  const fail = problem => report('error '+String(problem)+' '+(problem?.stack || ''))
  window.addEventListener('error', event => fail(event.error||event.message))
  window.addEventListener('unhandledrejection',event=>fail(event.reason))
  console.error = (...args)=>fail(args.join(' '))
  const proto=WebGL2RenderingContext.prototype
  const shaderSource=proto.shaderSource
  const attachShader=proto.attachShader
  const useProgram=proto.useProgram
  const drawElementsInstanced=proto.drawElementsInstanced
  const tagged=new WeakSet()
  let special=false
  let fogDraws=0
  proto.shaderSource=function(shader, source){
    if(source.includes('pearl*alpha,alpha') && source.includes('nearBank')) tagged.add(shader)
    return shaderSource.call(this,shader,source)
  }
  proto.attachShader=function(program, shader){
    if(tagged.has(shader)) tagged.add(program)
    return attachShader.call(this,program,shader)
  }
  proto.useProgram=function(program){
    special=tagged.has(program)
    return useProgram.call(this,program)
  }
  proto.drawElementsInstanced=function(...args){
    if(special && args[1]>0 && args[4]>0)fogDraws++
    return drawElementsInstanced.apply(this,args)
  }
  let next = []
  let elapsed = 0
  window.requestAnimationFrame = callback=>next.push(callback)
  const el = id => document.getElementById(id)
  const check = (yes, text) => {
    if (!yes) throw new Error(text+' '+el('take').textContent+' '+el('note').textContent)
  }
  function key(code,action='keydown') {
    window.dispatchEvent(new KeyboardEvent(action,{code,bubbles:true,cancelable:true}))
  }
  function press(code) {
    key(code)
    key(code,'keyup')
  }
  async function run(){
    let tries=0
    while(el('curtain')?.style.opacity!=='0' || !next.length) {
      if(++tries>590) throw new Error('loading timeout')
      await delay(80)
    }
    const canvas=document.querySelector('canvas')
    const gl=canvas.getContext('webgl2')
    check(gl,'WebGL 2')
    const sheet=document.createElement('canvas')
    sheet.width=canvas.width
    sheet.height=canvas.height*2
    const ctx=sheet.getContext('2d')
    report('Local release '+document.title+' '+location.search+' WebGL2 '+canvas.width+'x'+canvas.height)
    elapsed=performance.now()+80
    async function step(count, capture) {
      for(let i=0;i<count;i++){
        check(next.length,'No next frame')
        const now=next
        next=[]
        elapsed+=el('hud').classList.contains('ceremony') ? 180 : 80
        now.forEach(callback=>callback(elapsed))
        if(i===count-1&&capture!==undefined)ctx.drawImage(canvas,0,canvas.height*capture)
        const error=gl.getError()
        check(!error&&!gl.isContextLost(),'GL error '+error)
        await delay(8)
      }
    }
    if(location.search==='?bell'){
      await step(2)
      check(!el('ring').hidden && el('ring').textContent.includes('叩钟'),'Bell unavailable')
      press('KeyF')
      await step(7)
      check(el('hud').classList.contains('ceremony'),'Bell cinematic')
      await step(99)
      check(fogDraws===0,'Mist active early')
      report('Bell and early flyover OK')
      await step(26,1)
      check(fogDraws>0,'Missing active mist draw calls')
      report('Cloud shader rendered during coil. Instanced submissions: '+fogDraws)
      await step(27)
      const endDraws=fogDraws
      await step(40)
      check(fogDraws===endDraws,'Mist active after departure')
      report('Full ritual completed, mist stopped after '+fogDraws+' calls')
      await step(40)
      check(!el('ring').hidden && el('ring').textContent.includes('乘龙'),'No riding prompt')
      report('Bell / ceremony / summon OK')
      press('KeyF')
      await step(34)
      check(el('take').textContent==='下龙','Boarding')
      press('KeyF')
      await step(19)
      check(el('take').textContent!=='下龙','Leaving')
      press('KeyR')
      if(el('cycle').classList.contains('night'))press('KeyN')
      await step(25,0)
      check(el('take').textContent==='御剑','Restart')
      check(fogDraws===endDraws,'Mist leaked from ritual')
      report('Mount / ride / leave / town restart OK')
    }else{
      check(el('take').textContent==='御剑','Initial state')
      await step(2,0)
      key('KeyW')
      await step(24)
      key('KeyW','keyup')
      press('KeyH')
      check(el('hud').classList.contains('hidden'),'Hide HUD')
      press('KeyH')
      press('KeyN')
      check(el('cycle').classList.contains('night'),'Night')
      await step(16,1)
      report('Town / movement input / HUD / night OK')
      press('Space')
      await step(29)
      check(el('take').textContent==='落地','Flight')
      press('KeyN')
      press('KeyR')
      await step(3)
      check(el('take').textContent==='御剑'&&!el('cycle').classList.contains('night'),'Restart')
      report('Flight / day / return OK')
    }
    const data=sheet.toDataURL('image/jpeg',.96).split(',')[1]
    for(let i=0;i<data.length;i+=262144)report('part '+data.slice(i,i+262144))
    report('complete')
  }
  window.addEventListener('load',()=>run().catch(fail))
})()
