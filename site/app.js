import {Tank,readField} from './tank.js'
const $=id=>document.getElementById(id)
const channels=[5,7,9], views=['angled','overhead','section']
const reduced=matchMedia('(prefers-reduced-motion: reduce)')
const initial=()=>({time:13,probe:null,view:'angled',gauge:1,playing:!reduced.matches,reveal:false,compare:false,flow:true})
const state={...initial(),zh:false}
const tx=(en,zh)=>state.zh?zh:en
const fmt=x=>x==null?'—':x.toFixed(2)
const pressed=(el,value)=>el.setAttribute('aria-pressed',String(value))
const label=(el,name)=>{el.title=name;el.setAttribute('aria-label',name)}
const dataUrl='./data.json'
let data, tank, second, previous, lastFrame=-1
const selected=()=>channels[state.gauge]

function localize(){
  const {zh,view,compare,flow,gauge,reveal,playing}=state
  document.documentElement.lang=zh?'zh-CN':'en'
  document.title=tx('Wave tank · Monai Valley','波浪水槽 · 莫奈谷')
  for(const el of document.querySelectorAll('[data-en]')) el.textContent=zh?el.dataset.zh:el.dataset.en
  $('compare').lastElementChild.textContent=compare?tx('Original seabed','恢复原地形'):tx('Change the seabed','改变海床')
  $('stage').classList.toggle('pair',compare)
  $('original').hidden=$('altered').hidden=!compare
  $('original').innerHTML=tx('<b>Original bed</b>Reference model','<b>原始海床</b>基准模拟')
  $('scenario').innerHTML=tx('<b>Shoal +'+data.raiseMm+' mm</b>Model prediction only · No lab measurement','<b>浅滩抬高 '+data.raiseMm+' mm</b>仅为模型预测 · 无实验测量')
  $('magnify').textContent=({angled:tx('Vertical ×4.1','垂直放大 4.1 倍'),overhead:tx('Plan · +y ↑','平面 · +y ↑'),section:tx('Vertical ×6','垂直放大 6 倍')})[view]
  $('legend').style.visibility=view==='section'?'hidden':'visible'
  for(const id of views) pressed($(id),id===view)
  for(const id of ['flow','play','compare','reveal']) pressed($(id),id==='play'?playing:state[id])
  label($('play'),playing?tx('Pause','暂停'):tx('Play','播放'))
  $('play').innerHTML='<svg viewBox="0 0 24 24"><path d="'+(playing?'M6 5h4v14H6zM14 5h4v14h-4z':'M7 4v16l13-8Z')+'"/></svg>'
  label($('clock'),tx('Time in seconds','时间（秒）'))
  label($('reset'),tx('Reset','重置'))
  label($('jump'),tx('Jump to the predicted first crest','跳至预测首峰'))
  const active=selected()
  for(const [i,ch] of channels.entries()){
    const b=$('g'+ch), p=data.peaks.base[i]
    pressed(b,i===gauge)
    label(b,tx('Gauge '+ch+' at x = 4.521 m, y = ','测点 '+ch+'，x = 4.521 m，y = ')+(1.196+i*.5).toFixed(3)+' m')
    b.querySelector('.arrival').innerHTML='<small>'+tx('Crest','首峰')+'</small>'+fmt(p.t)+' s'
  }
  $('active').textContent='G'+active+tx(' · Level (mm)',' · 水位 (mm)')
  $('otherKey').hidden=!(compare||reveal)
  $('otherKey').textContent=compare?tx('Raised bed','抬高浅滩'):tx('Lab','实测')
  $('observed').hidden=!reveal||compare
  $('altResult').hidden=!compare
  $('reveal').hidden=compare
  $('reveal').lastElementChild.textContent=reveal?tx('Hide the measurement','隐藏实测曲线'):tx('Reveal the measurement','显示实验测量')
  const a=data.peaks.base[gauge], b=data.peaks[compare?'changed':'lab'][gauge]
  $('peak').textContent=fmt(a.t)+' s'
  $('level').textContent=fmt(a.mm)+' mm'
  $('jump').disabled=a.t==null
  const other=compare?$('altResult'):$('observed')
  other.querySelector('b').textContent=fmt(b.t)+' s'
  other.querySelector('strong').textContent=fmt(b.mm)+' mm'
  const sign=compare?-1:1
  const dt=sign*(a.t-b.t), dh=sign*(a.mm-b.mm)
  const diffTime=Math.abs(dt)<.001?tx('on time (0.00 s)','同时到达（0.00 s）'):
    tx(fmt(Math.abs(dt))+' s '+(compare?(dt>0?'later':'earlier'):(dt>0?'late':'early')),(dt>0?'晚':'早')+fmt(Math.abs(dt))+' s')
  const diffHeight=Math.abs(dh)<.005?tx('same height (0.00 mm)','等高（0.00 mm）'):tx(fmt(Math.abs(dh))+' mm '+(dh>0?'high':'low')+(compare?'er':''),(dh>0?'高':'低')+fmt(Math.abs(dh))+' mm')
  let sentence=tx((compare?'Raised bed':'Model')+' · '+diffTime+' · '+diffHeight,(compare?'抬高后':'预测')+' · '+diffTime+' · '+diffHeight)
  if(a.t==null||b.t==null) sentence=tx('No clear crest.','未识别出清晰波峰。')
  if(a.flag||b.flag) sentence+=' '+(b.flag.includes('multiple')?tx('Flat lab peak. Timing uncertain.','实测峰顶平坦，时刻不确定。'):tx('Uncertain pick at window edge.','峰值位于时间窗边缘，存在不确定性。'))
  $('error').textContent=(compare||reveal)?sentence:''
  label($('chart'),tx('Elevation at gauge '+active+' in millimetres over 22.5 seconds. ','测点 '+active+' 在 22.5 秒内的水位，单位为毫米。')+$('error').textContent)
  label($('first'),tx('Original bed. Gauge markers at x = 4.521 m.','原始海床。测点位于 x = 4.521 m。'))
  label($('second'),tx('Model with a raised shoal.','抬高浅滩的模型。'))
  notes()
}
function notes(){
  const score=data.scores[state.gauge], id=selected()
  const metric='G'+id+' · RMSE '+fmt(score.rmse_mm)+' mm · '+score.n+'/451'
  const msg=tx('The common record runs from 0 to 22.50 s. Compare 451 unshifted water levels relative to still water. Dry readings are gaps.','共同时间段为 0 至 22.50 秒。以静水面为零点，逐点比较 451 个水位值，不平移时间轴。干点留空。')
  $('notes').innerHTML=tx(
    '<div><b>Monai Valley, Japan · 1:400</b><p>A laboratory wave enters at x = 0. G5, G7 and G9 lie at x = 4.521 m and y = 1.196, 1.696 and 2.196 m. The model uses the incident wave and bed alone. No gauges were used for tuning.</p><b>What counts as arrival?</b><p>From 10 s, find five readings in a row at or above 5 mm. Pick the highest sample in the next 2.50 s, stopping earlier for a sustained fall below 5 mm. This is the first positive crest, after the drawdown. A plateau or nearly tied peaks can make timing ambiguous.</p></div>',
    '<div><b>日本莫奈谷 · 1:400</b><p>实验波从 x = 0 处进入。G5、G7、G9 均位于 x = 4.521 m，y 依次为 1.196、1.696 和 2.196 m。预测只用入射波与地形，未用测点调参。</p><b>如何定义到达？</b><p>从第 10 秒起找到连续五个不低于 5 mm 的读数，取此后 2.50 秒内的最大值。若持续降到 5 mm 以下则提前结束。这里关注先退水后出现的首个正波峰。平坦峰顶或相近的多峰会使计时不确定。</p></div>'
  )+'<div><b>'+(!state.compare&&state.reveal?metric:tx('Lab comparison','实验对照'))+'</b><p>'+msg+'</p><p>'+tx(
    'At G9 the predicted crest is close, but the model falls too slowly just after it. Depth averaging cannot resolve overturning, bubbles or spray. The raised shoal is hypothetical. It uses the same incident wave.',
    'G9 的峰值接近实测，但模拟峰后水位回落偏慢。深度平均模型无法解析波浪翻卷、气泡或飞溅。抬高浅滩是假设情景，入射波保持不变。')+'</p></div>'+tx(
    '<div><b>Reading the tank</b><p>Cached surface and velocity frames show every other cell of the 320 × 200 model every 0.10 s. Depth is sampled near the selected gauge. The graph and peaks use the original 0.05 s records. Surface tint shows level with lighting for relief. Curves on the bed follow elevation. Arrows show depth-averaged flow. A dashed ring marks the changed shoal.</p></div><div><b>Controls</b><p>Space plays or pauses. Arrow keys step by 0.05 s. Press 5, 7 or 9 to change gauge and R to reset. Click the tank to pause and sample local depth. Click the graph to seek. The first-crest button goes to the original prediction. Recompute other shoal heights with the command in the source README.</p></div>',
    '<div><b>读图方法</b><p>缓存回放从 320 × 200 网格中每隔一个单元采样一次，每 0.10 秒一帧。水深取自所选测点附近。曲线和峰值使用原始 0.05 秒序列。表面颜色表示水位，明暗表现起伏。海床曲线为等高线，箭头表示深度平均流速，虚线圈标记抬高的浅滩。</p></div><div><b>操作方法</b><p>按空格播放或暂停，左右方向键每次移动 0.05 秒。按 5、7、9 选择测点，按 R 重置。点击水槽可暂停并查看局部水深。点击曲线图可跳转时刻。首峰按钮跳至原地形的预测首峰。其他浅滩高度可用源码说明中的命令重新计算。</p></div>')
}

function plot(canvas,i,small=false){
  const w=canvas.clientWidth,h=canvas.clientHeight
  if(!w||!h)return
  const ratio=Math.max(2,devicePixelRatio)
  if(canvas.width!==Math.round(w*ratio)||canvas.height!==Math.round(h*ratio)){
    canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio)
  }
  const c=canvas.getContext('2d')
  c.setTransform(ratio,0,0,ratio,0,0);c.clearRect(0,0,w,h)
  const left=small?3:28, right=w-(small?3:9), top=small?2:12, bottom=h-(small?3:23)
  const X=t=>left+(right-left)*t/22.5, Y=y=>bottom-(bottom-top)*(y+15)/65
  if(!small){
    c.font='11px "Segoe UI",sans-serif';c.textBaseline='middle';c.fillStyle='#a6bbd0'
    for(const n of [-10,0,20,40]){
      c.textAlign='right'; c.fillText(n,left-7,Y(n))
      c.strokeStyle=n?'#293d50':'#48647a'
      c.beginPath();c.moveTo(left,Y(n));c.lineTo(right,Y(n));c.stroke()
    }
    for(const t of [0,5,10,15,20]){
      c.textAlign='center';c.fillText(t+' s',X(t),bottom+13)
    }
    c.strokeStyle='#bdd6e7aa';c.setLineDash([3,4]);c.beginPath()
    c.moveTo(X(state.time),top);c.lineTo(X(state.time),bottom);c.stroke();c.setLineDash([])
  }
  function trace(run,color,dashed){
    const a=data[run][i]
    c.lineJoin='round'
    c.beginPath()
    let valid=false
    for(let j=0;j<a.length;j++){
      if(a[j]==null){valid=false;continue}
      const x=X(data.t[j]),y=Y(a[j])
      if(valid)c.lineTo(x,y);else c.moveTo(x,y)
      valid=true
    }
    c.setLineDash(dashed?[5,3]:[])
    c.strokeStyle=color;c.lineWidth=small?1.45:2;c.stroke();c.setLineDash([])
    const val=a[Math.round(state.time*20)]
    if(val!=null){
      c.fillStyle=color;c.lineWidth=1.5;c.strokeStyle='#102033'
      const x=X(state.time),y=Y(val)
      c.beginPath()
      if(dashed)c.rect(x-3.8,y-3.8,7.6,7.6);else c.arc(x,y,small?3:4.6,0,Math.PI*2)
      c.fill();c.stroke()
    }
  }
  trace('base',small&&i!==state.gauge?'#7eaac6':'#57efda',false)
  if(!small&&(state.compare||state.reveal))trace(state.compare?'changed':'lab','#ffbf73',true)
}
function draw(force=true){
  if(!tank)return
  const sample=Math.round(state.time*20), frame=Math.round(state.time*10)
  if(force||frame!==lastFrame){
    tank.draw(state)
    if(state.compare)second.draw(state)
    lastFrame=frame
    $('inspection').textContent=(state.probe==null?'G'+selected():tank.location)+tx(' depth ≈ ',' 附近水深 ≈ ')+tank.inspection+(state.compare?' / '+second.inspection:'')+
      tx('  ·  Reduced replay 160 × 100 · 10 Hz','  ·  降采样回放 160 × 100 · 10 Hz')
  }
  $('clock').value=sample/20
  $('clock').style.setProperty('--p',state.time/22.5*100+'%')
  $('now').textContent=fmt(sample/20)+' s'
  for(const [i,ch] of channels.entries()){
    const b=$('g'+ch), value=data.base[i][sample]
    b.querySelector('.current').textContent=value==null?tx('Dry','出露'):fmt(value)+' mm'
    plot(b.querySelector('canvas'),i,true)
  }
  plot($('chart'),state.gauge)
}
function change(args){
  if('view' in args||'gauge' in args||args.playing)state.probe=null
  Object.assign(state,args)
  previous=performance.now()
  localize();draw()
}
function tick(now){
  if(state.playing&&!document.hidden){
    const step=Math.min(.15,Math.max(0,(now-previous)/1000))
    const before=Math.round(state.time*20)
    state.time+=step
    if(state.time>22.5)state.time=0
    if(Math.round(state.time*20)!==before) draw(false)
  }
  previous=now
  requestAnimationFrame(tick)
}
function ready(){
  for(const [i,ch] of channels.entries()){
    const b=document.createElement('button')
    b.className='gauge';b.id='g'+ch
    b.innerHTML='<strong>G'+ch+'</strong><span class="current"></span><canvas aria-hidden="true"></canvas><span class="arrival"></span>'
    b.onclick=()=>change({gauge:i})
    $('gauges').append(b)
  }
  for(const view of views) $(view).onclick=()=>change({view})
  for(const t of [tank,second])t.canvas.onclick=e=>{
    const i=t.point(e.offsetX,e.offsetY)
    if(i!=null)change({gauge:i})
    else change({playing:false,probe:t.pick(e.offsetX,e.offsetY)})
  }
  $('chart').onclick=e=>change({time:Math.round(450*Math.max(0,Math.min(1,(e.offsetX-28)/($('chart').clientWidth-37))))/20,playing:false})
  $('play').onclick=()=>change({playing:!state.playing})
  $('reset').onclick=()=>change(initial())
  $('lang').onclick=()=>change({zh:!state.zh})
  $('flow').onclick=()=>change({flow:!state.flow})
  $('jump').onclick=()=>change({playing:false,time:data.peaks.base[state.gauge].t??state.time})
  $('reveal').onclick=()=>change({playing:false,reveal:!state.reveal,time:state.reveal?state.time:data.peaks.base[state.gauge].t??state.time})
  $('compare').onclick=()=>change({compare:!state.compare,playing:!reduced.matches,time:13,reveal:false})
  $('clock').oninput=e=>change({time:Number(e.target.value),playing:false})
  document.addEventListener('keydown',e=>{
    if(e.metaKey||e.altKey||e.ctrlKey)return
    if(e.key===' '&&!e.target.closest('button,summary,a')){e.preventDefault();$('play').click()}
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
      e.preventDefault()
      change({playing:false,time:Math.max(0,Math.min(450,Math.round(state.time*20)+(e.key==='ArrowRight'?1:-1)))/20})
    }
    if(channels.includes(Number(e.key)))$('g'+e.key).click()
    if(e.key.toLowerCase()==='r')$('reset').click()
  })
  $('loading').hidden=true;$('workbench').hidden=false;$('compare').disabled=false
  window.addEventListener('resize',()=>draw())
  change({})
  window.benchmarkRender=()=>{
    const old=state.time
    const start=performance.now()
    for(let i=0;i<30;i++){state.time=13+i*.15;draw()}
    const ms=(performance.now()-start)/30
    state.time=old;draw()
    return ms
  }
  requestAnimationFrame(tick)
}
try{
  const [records,base,altered]=await Promise.all([fetch(dataUrl).then(r=>r.json()),readField('./base.bin'),readField('./changed.bin')])
  data=records;tank=new Tank($('first'),base);second=new Tank($('second'),altered)
  ready()
}catch(error){
  $('loading').hidden=false
  $('loading').textContent='Could not load the replay. Reload in a current browser. '+error.message
  console.error(error)
}
