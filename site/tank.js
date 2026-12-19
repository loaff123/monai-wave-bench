// Orthographic height field. All geometry is derived from bed and water samples.
// Pixel rasterization lets the inclined view run in plain Canvas 2D, without a GPU API.
const W = 160, H = 100, N = W*H, frames = 226
const LX = 5.448, LY = 3.402, gauges = [1.196,1.696,2.196]
const clamp = (x,a,b) => Math.max(a,Math.min(x,b))
const cell = (x,y) => clamp(Math.round(x/LX*W-.75),0,W-1) + W*clamp(Math.round(y/LY*H-.75),0,H-1)
const gx = i => (i+.75)/W*LX, gy = j => (j+.75)/H*LY
export async function readField(url){
  const response = await fetch(url)
  if(!response.ok) throw Error(url+" "+response.status)
  const bytes = await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
  if(bytes.byteLength !== N*(2+4*frames)) throw Error('Invalid field length')
  return {
    bed:new Int16Array(bytes,0,N), eta:new Int16Array(bytes,2*N,frames*N),
    u:new Int8Array(bytes,(2+frames*2)*N,frames*N), v:new Int8Array(bytes,(2+frames*3)*N,frames*N)
  }
}

function line(c,pts,color,width=1,fill){
  c.beginPath()
  pts.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y))
  if(fill){c.closePath();c.fillStyle=fill;c.fill()}
  if(color){c.strokeStyle=color;c.lineWidth=width;c.stroke()}
}
function disc(c,x,y,r,bg,stroke){
  c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=bg;c.fill()
  if(stroke){c.lineWidth=1.5;c.strokeStyle=stroke;c.stroke()}
}
function text(c,s,x,y,col,align='center',size=11){
  c.font='600 '+size+'px "Segoe UI",sans-serif'
  c.fillStyle=col;c.textAlign=align;c.textBaseline='middle';c.fillText(s,x,y)
}
function arrow(c,x,y,dx,dy,col,width=1){
  const l = Math.hypot(dx,dy)
  if(l<3) return
  const a = Math.min(4,l*.43)/l
  line(c,[[x-dx*.5,y-dy*.5],[x+dx*.5,y+dy*.5]],col,width)
  x+=dx*.5;y+=dy*.5
  line(c,[[x-a*dx+a*dy*.65,y-a*dy-a*dx*.65],[x,y],[x-a*dx-a*dy*.65,y-a*dy+a*dx*.65]],col,width)
}

// Piecewise-linear stage colours (mm). Lighting and transparency add relief.
const stops=[[-35,14,26,97],[-8,18,74,154],[0,9,135,178],[12,10,205,208],[30,120,249,224],[55,230,255,222],[85,255,252,193]]
function water(mm){
  let j=1
  while(j<stops.length-1 && mm>stops[j][0]) j++
  const a=stops[j-1], b=stops[j], w=clamp((mm-a[0])/(b[0]-a[0]),0,1)
  return [a[1]+(b[1]-a[1])*w,a[2]+(b[2]-a[2])*w,a[3]+(b[3]-a[3])*w]
}
const lut = Array.from({length:1201},(_,i)=>water(i/10-35))

// Gouraud shaded triangles. Sort vertices by x and sweep columns between edges.
function triangle(buf,width,height,mesh,a,b,c){
  if(mesh[a]>mesh[b]) [a,b]=[b,a]
  if(mesh[b]>mesh[c]) [b,c]=[c,b]
  if(mesh[a]>mesh[b]) [a,b]=[b,a]
  const ax=mesh[a], bx=mesh[b], cx=mesh[c]
  for(let x=Math.max(0,Math.ceil(ax));x<cx && x<width;x++){
    const d=x<bx?a:b, e=x<bx?b:c
    const r=(x-mesh[d])/(mesh[e]-mesh[d]), s=(x-ax)/(cx-ax)
    const y0=mesh[d+1]*(1-r)+mesh[e+1]*r, y1=mesh[a+1]*(1-s)+mesh[c+1]*s
    const end=Math.min(height,Math.ceil(Math.max(y0,y1)))
    const red=mesh[d+2]*(1-r)+mesh[e+2]*r, R=mesh[a+2]*(1-s)+mesh[c+2]*s-red
    const green=mesh[d+3]*(1-r)+mesh[e+3]*r, G=mesh[a+3]*(1-s)+mesh[c+3]*s-green
    const blue=mesh[d+4]*(1-r)+mesh[e+4]*r, B=mesh[a+4]*(1-s)+mesh[c+4]*s-blue
    for(let y=Math.max(0,Math.ceil(Math.min(y0,y1)));y<end;y++){
      const k=(x+width*y)*4, t=(y-y0)/(y1-y0)
      buf[k]=red+R*t;buf[k+1]=green+G*t;buf[k+2]=blue+B*t;buf[k+3]=255
    }
  }
}

export class Tank {
  constructor(canvas,field){
    this.canvas=canvas
    this.c=canvas.getContext('2d')
    this.field=field
    this.layer=document.createElement('canvas')
    this.mesh=new Float32Array(N*5)
    this.targets=[]
  }
  point(x,y) {
    let distance=16, result
    for(const p of this.targets){
      const d=Math.hypot(p.x-x,p.y-y)
      if(d<distance){distance=d;result=p.i}
    }
    return result
  }
  pick(x,y) {
    if(this.slice)return this.slice(x)
    let found=null, best=100
    for(let k=0;k<N;k++){
      const d=(this.mesh[5*k]/this.dpr-x)**2+(this.mesh[5*k+1]/this.dpr-y)**2
      if(d<best){best=d;found=k}
    }
    return found
  }
  draw(state){
    const {canvas,c,field,mesh,layer}=this
    const {time,view,zh,gauge,flow,compare}=state
    const overhead=view==='overhead', section=view==='section'
    const w=canvas.clientWidth, h=canvas.clientHeight, compact=w<530
    if(!w||!h) return
    const dpr=Math.min(2,Math.max(1.25,devicePixelRatio))
    this.dpr=dpr;this.slice=null
    const tiny=w<260
    const width=Math.round(w*dpr), height=Math.round(h*dpr)
    if(canvas.width!==width || canvas.height!==height){
      canvas.width=layer.width=width
      canvas.height=layer.height=height
      this.img=layer.getContext('2d').createImageData(width,height)
    }
    c.setTransform(dpr,0,0,dpr,0,0)
    c.clearRect(0,0,w,h);c.lineJoin='round';c.lineCap='round'
    this.targets=[]
    const {bed,u,v}=field
    const f=Math.round(time*10)*N, eta=field.eta.subarray(f,f+N)
    const surface=k=>(eta[k]===-32768?bed[k]:eta[k])/100000
    const dry=k=>eta[k]===-32768
    const floor=-.161
    const angle=overhead?0:.31, rise=overhead?0:.157, back=overhead?1:.525, vert=overhead?0:4.1
    const span=LX+LY*angle, tall=LX*rise+LY*back+vert*(.125-floor)
    const scale=Math.min((w-(compact?20:56))/span,(h-(compact?22:38))/tall)
    const ox=w/2-scale*span/2+scale*angle*LY
    const oy=h/2+scale*tall/2+scale*vert*floor
    const P=(x,y,z=0)=>[ox+scale*(x-y*angle),oy-scale*(x*rise+y*back+z*vert)]
    const at=(i,j)=>P(gx(i),gy(j),surface(i+j*W))
    const edges=(z)=>[P(0,0,z),P(LX,0,z),P(LX,LY,z),P(0,LY,z),P(0,0,z)]
    const size=compact?10:12
    const y0=gauges[gauge]
    const k0=cell(4.521,y0)
    const pos=state.probe??k0
    const depth=dry(pos)?0:Math.max(0,(eta[pos]-bed[pos])/100)
    this.location='x '+gx(pos%W).toFixed(2)+' m, y '+gy(Math.floor(pos/W)).toFixed(2)+' m'
    const marker=([x,y])=>{
      disc(c,x,y,6,'#fcefaf','#071721')
      disc(c,x,y,2,'#071721')
    }
    this.inspection = dry(pos)?(zh?'出露':'Dry'):depth.toFixed(1)+' mm'
    if(section){
      const row=Math.floor(k0/W)*W
      const left=compact?32:50, sx=(w-left-16)/LX, sy=sx*6
      const mid=h*.49, pt=(x,z)=>[left+x*sx,mid-sy*z]
      this.slice=x=>cell((x-left)/sx,y0)
      const base=[], top=[], bottom=[]
      for(let i=0;i<W;i++){
        base.push(pt(gx(i),bed[row+i]/1e5));top.push(pt(gx(i),surface(row+i)))
      }
      bottom.push(pt(LX,floor),pt(0,floor))
      const gr=c.createLinearGradient(0,mid-sy*.04,0,mid+sy*.14)
      gr.addColorStop(0,'#6effea');gr.addColorStop(.3,'#119fc3');gr.addColorStop(1,'#083d77')
      line(c,[...top,...base.slice().reverse()],null,0,gr)
      line(c,[...base,...bottom],'#a99779',1,'#655441')
      line(c,base,'#efd49f',1.8)
      for(let i=1;i<W;i++) if(!dry(row+i)) line(c,[top[i-1],top[i]],'#c6ffff',2)
      for(const mm of (tiny?[-100,0,100]:[-100,-50,0,50,100])){
        const y=pt(0,mm*.001)[1]
        c.setLineDash([3,5]);line(c,[[left,y],[w-12,y]],mm?'#bfddee41':'#e5ffffbb');c.setLineDash([])
        text(c,mm,left-5,y,'#c8d8e5','right',size)
      }
      for(let i=0;i<=5;i+=tiny?2:1) text(c,i+' m',pt(i,0)[0],pt(0,floor)[1]+14,'#bfd3df','center',size)
      text(c,'mm',left-4,pt(0,.10)[1]-20,'#c4dae6','right',size)
      text(c,'y ≈ '+gy(Math.floor(k0/W)).toFixed(3)+' m',left+12,Math.max(12,pt(0,.11)[1]-8),'#c4dae6','left',size)
      if(flow) for(let i=5;i<W-1;i+=tiny?24:10){
        if(dry(row+i)) continue
        arrow(c,top[i][0],(top[i][1]+base[i][1])/2,clamp(u[f+row+i]*(tiny?.4:.7),-22,22),0,'#eaffff',1.4)
      }
      if(state.probe!=null)marker(top[pos%W])
      const [x,y]=pt(4.521,surface(k0))
      line(c,[[x,pt(0,floor)[1]],[x,y-30]],'#f5f9fb',1)
      disc(c,x,y,4,'#071c29','#79ffec')
      text(c,'G'+(5+2*gauge),x,y-40,'#92ffed','center',size+1)
      return
    }

    // Translucent base plate and cut faces.
    c.save()
    c.shadowColor='#010815';c.shadowBlur=24;c.shadowOffsetY=14
    line(c,edges(floor-.012),'#456580',3,'#081823')
    c.restore()
    line(c,edges(floor),'#94aec0',1.3,'#172c3c')
    if(!overhead){
      for(const side of [0,1]){
        const waterline=[], rock=[], foot=[]
        const n=side?W:H
        for(let l=0;l<n;l++){
          const i=side?l:0, j=side?0:l
          waterline.push(at(i,j))
          rock.push(P(gx(i),gy(j),bed[i+j*W]/1e5))
          foot.push(P(gx(i),gy(j),floor))
        }
        line(c,[...waterline,...rock.slice().reverse()],'#5ec9d9',1,side?'#105780':'#0b4265')
        line(c,[...rock,...foot.slice().reverse()],'#998669',1,side?'#907959':'#524d47')
        for(let r=.12;r<1;r+=.14) line(c,rock.map(([x,y],i)=>[x,y+(foot[i][1]-y)*r]),'#372f2a55',1)
        for(let i=0;i<n;i+=4) line(c,[waterline[i],rock[i]],'#92f6ff23',.7)
        for(let i=0;i<4;i++) line(c,waterline.map(([x,y],j)=>[x,y+(rock[j][1]-y)*(i+1)/6]),'#90effe24',.8)
        line(c,rock,'#ffe1a6',1)
        line(c,waterline,'#b0ffff',2)
        line(c,foot,'#b0d7e5',1.1)
      }
    }
    const img=this.img
    img.data.fill(0)
    for(let j=0;j<H;j++) for(let i=0;i<W;i++){
      const k=j*W+i, p=k*5, z=surface(k)
      const left=i?k-1:k,right=i<W-1?k+1:k,front=j?k-W:k,rear=j<H-1?k+W:k
      const x=gx(i), y=gy(j)
      mesh[p]=(ox+scale*(x-angle*y))*dpr
      mesh[p+1]=(oy-scale*(x*rise+y*back+z*vert))*dpr
      const dx=(surface(right)-surface(left))*65, dy=(surface(rear)-surface(front))*65
      const light=(.6*dx-.38*dy+.75)/Math.sqrt(1+dx*dx+dy*dy)
      if(dry(k)){
        const grain=((k*1733)%127)/127
        const tint=.75+.43*light+grain*.06
        mesh[p+2]=(185+z*344)*tint
        mesh[p+3]=(151+z*464)*tint
        mesh[p+4]=(107+z*520)*tint
      }else{
        const rgb=lut[clamp(Math.round(eta[k]/10)+350,0,1200)]
        const shallows=clamp(1-(eta[k]-bed[k])/15000,0,1)
        const shore=(dry(left)||dry(right)||dry(front)||dry(rear))?46:0
        const brightness=.72+.26*shallows+.3*(light-.6)
        const sheen=clamp((light-.78)*230,0,52)+shore
        mesh[p+2]=rgb[0]*brightness+sheen+shallows**3*16
        mesh[p+3]=rgb[1]*brightness+sheen+shallows*17
        mesh[p+4]=rgb[2]*brightness+sheen+21
      }
    }
    for(let j=H-2;j>=0;j--) for(let i=W-2;i>=0;i--){
      const a=(j*W+i)*5,b=a+5,d=a+W*5,e=d+5
      triangle(img.data,width,height,mesh,e,b,d)
      triangle(img.data,width,height,mesh,a,b,d)
    }
    layer.getContext('2d').putImageData(img,0,0)
    c.drawImage(layer,0,0,width/dpr,height/dpr)

    // Intersections with constant bed elevations. Sparse reference lines under water.
    for(const land of [false,true]){
      c.beginPath()
      for(let j=0;j<H-1;j++) for(let i=0;i<W-1;i++){
        const k=j*W+i
        if(dry(k)!==land) continue
        const a=bed[k], b=bed[k+1], d=bed[k+W], e=bed[k+W+1]
        const step=land?1250:1000
        for(let level=Math.ceil(Math.min(a,b,d,e)/step)*step;level<Math.max(a,b,d,e);level+=step){
          let first=true
          const edge=(s,t,l,r)=>{
            if((s>level)===(t>level))return
            const v=(level-s)/(t-s),x=(mesh[l*5]*(1-v)+mesh[r*5]*v)/dpr,y=(mesh[l*5+1]*(1-v)+mesh[r*5+1]*v)/dpr
            if(first)c.moveTo(x,y);else c.lineTo(x,y)
            first=!first
          }
          edge(a,b,k,k+1);edge(b,e,k+1,k+W+1);edge(e,d,k+W+1,k+W);edge(d,a,k+W,k)
        }
      }
      c.strokeStyle=land?'#5a392753':'#bbfbff47';c.lineWidth=land?.9:.8;c.stroke()
    }
    for(const axis of [0,1]) for(let l=0;l<(axis?H:W);l+=10){
      const pts=[]
      for(let n=0;n<(axis?W:H);n++){
        const i=axis?n:l,j=axis?l:n
        pts.push(at(i,j))
      }
      line(c,pts,'#e0ffff20',.8)
    }
    if(flow){
      for(let j=6;j<H;j+=tiny?22:12) for(let i=6;i<W-3;i+=tiny?22:12){
        const k=f+i+j*W
        if(dry(k-f)) continue
        const [x,y]=at(i,j)
        const s=tiny?.25:compact?.34:.66
        c.shadowBlur=2;c.shadowColor='#002755'
        arrow(c,x,y,(u[k]-angle*v[k])*s,-(rise*u[k]+back*v[k])*s,'#ecffffd9',compact?1:1.35)
        c.shadowBlur=0
      }
    }
    if(!overhead){
      const lid=edges(.137)
      for(const i of [0,1,3]){
        line(c,[lid[i],edges(floor)[i]],'#c2e9ff77',1)
      }
      line(c,lid,'#aed9ef66',1.1)
      line(c,[lid[3],lid[0],lid[1]],'#d9faff99',1.25)
      for(let i=0;i<=50;i++){
        line(c,[P(i/10,0,floor),P(i/10,0,floor+(i%5?.006:.013))],'#e8f6ffbf',.9)
      }
    }
    if(!compact){
      const label=P(LX/2,0,floor)
      c.save();c.translate(...label);c.rotate(-Math.atan(rise))
      text(c,'5.448 m',0,15,'#94adbf','center',11);c.restore()
      const mid=P(0,LY/2,floor)
      c.save();c.translate(...mid);c.rotate(-Math.atan2(-back,angle))
      text(c,'3.402 m',0,16,'#94adbf','center',11);c.restore()
    }

    const gaugePts=gauges.map(y=>P(4.521,y,surface(cell(4.521,y))))
    for(let i=2;i>=0;i--){
      const [x,y]=gaugePts[i], chosen=gauge===i, color=chosen?'#58f6de':'#feffff'
      const r=tiny?8:compact?11:15
      // Stagger labels to keep closely spaced instruments distinct at phone scale.
      const tx=overhead?x-(tiny?20:compact?31:46):clamp(x+(1-i)*(compact?16:29),r+1,w-r-1)
      const ty=overhead?y+(1-i)*(tiny?6:0):Math.max(r+2,y-(compact?29:53)-(i===2?5:0))
      line(c,[[x,y],[tx,ty]],'#092436ac',3)
      line(c,[[x,y],[tx,ty]],color,1.3)
      if(chosen)disc(c,x,y,compact?7:10,'#0d283a55',color)
      disc(c,x,y,compact?3:4.5,'#082434',color)
      disc(c,tx,ty,r,chosen?color:'#102639',color)
      text(c,compact?String(i*2+5):'G'+(i*2+5),tx,ty,chosen?'#082032':'white','center',compact?11:12)
      this.targets.push({x:tx,y:ty,i},{x,y,i})
    }
    if(state.probe!=null)marker(at(pos%W,Math.floor(pos/W)))
    if(compare && canvas.id==='second'){
      const [x,y]=P(3.05,1.4,surface(cell(3.05,1.4)))
      c.setLineDash([3,3]);c.strokeStyle='#ffcb80';c.lineWidth=1.8;c.beginPath()
      c.ellipse(x,y,scale*.36,scale*back*.4,-rise,0,Math.PI*2);c.stroke();c.setLineDash([])
    }
  }
}
