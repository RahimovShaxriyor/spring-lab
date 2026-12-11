// Faceted bipyramids lit by a procedural studio environment.
export function mount(canvas) {
 if(canvas.dataset.mounted)return;
 canvas.dataset.mounted='true';
 const gl=canvas.getContext('webgl',{alpha:true,antialias:true,powerPreference:'low-power'});
 if(!gl){softwareScene(canvas);return}
 const vs=`attribute vec3 pos,norm;uniform float t,aspect,zoom,offset,tilt;varying vec3 N,P;
 void main(){float a=t+offset;mat3 rot=mat3(cos(a),0.,sin(a),0.,1.,0.,-sin(a),0.,cos(a));
 mat3 lean=mat3(.94,.342,0.,-.342,.94,0.,0.,0.,1.);mat3 rx=mat3(1.,0.,0.,0.,cos(tilt),sin(tilt),0.,-sin(tilt),cos(tilt));
 vec3 p=rx*lean*rot*pos*zoom+vec3(offset*.32,sin(t*1.4+offset)*.065+offset*.12,0.);
 N=normalize(rx*lean*rot*norm); P=p;float w=3.6-p.z;gl_Position=vec4(p.x*2.9/aspect,p.y*2.9,-p.z*.4,w);}`;
 const fs=`precision mediump float;varying vec3 N,P;
 void main(){vec3 eye=normalize(vec3(0.,0.,3.6)-P);vec3 n=normalize(N);vec3 r=reflect(-eye,n);
 float key=max(dot(n,normalize(vec3(-.8,.65,.7))),0.);float band=smoothstep(.06,.23,abs(r.x+.45*r.y));
 float fres=pow(1.-abs(dot(n,eye)),2.);vec3 c=mix(vec3(.18,.13,.42),vec3(.73,.76,.97),key*.72+band*.23);
 c+=vec3(.42,.4,.54)*(1.-band)+vec3(.28,.20,.48)*fres;
 c+=vec3(.46)*pow(max(dot(r,normalize(vec3(-.5,.7,1.))),0.),15.);
 gl_FragColor=vec4(c,1.);}`;
 function shader(type,src){const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);return s}
 const p=gl.createProgram(),v=shader(gl.VERTEX_SHADER,vs),f=shader(gl.FRAGMENT_SHADER,fs);
 gl.attachShader(p,v);gl.attachShader(p,f);gl.linkProgram(p);gl.useProgram(p);
 const vertices=[],n=7;
 function tri(a,b,c){const u=b.map((x,i)=>x-a[i]),v=c.map((x,i)=>x-a[i]);const normal=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];for(const pt of [a,b,c])vertices.push(...pt,...normal)}
 const ring=(i)=>[Math.cos(i*2*Math.PI/n)*.48,-.05,Math.sin(i*2*Math.PI/n)*.48];
 for(let i=0;i<n;i++){tri([0,1.05,0],ring(i+1),ring(i));tri([0,-.87,0],ring(i),ring(i+1))}
 const buf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(vertices),gl.STATIC_DRAW);
 ['pos','norm'].forEach((name,i)=>{const a=gl.getAttribLocation(p,name);gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,3,gl.FLOAT,false,24,i*12)});
 const locations=Object.fromEntries(['t','aspect','zoom','offset','tilt'].map(k=>[k,gl.getUniformLocation(p,k)]));
 gl.enable(gl.DEPTH_TEST);let angle=.4,dy=.13,dx=0,phase=.2,last=0,raf=0,visible=false;
 function frame(now){raf=0;if(!canvas.isConnected){cleanup();return}if(!visible||document.hidden)return;
 const calm=document.documentElement.dataset.calm==='true';
 if(!calm)phase+=Math.min((now-last)/1000,.06)*.38;last=now;
 angle+=(dx-angle)*.09;
 const ratio=Math.min(devicePixelRatio||1,1.5),w=Math.max(1,Math.round(canvas.clientWidth*ratio)),h=Math.max(1,Math.round(canvas.clientHeight*ratio));
 if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;gl.viewport(0,0,w,h)}
 gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
 gl.uniform1f(locations.t,phase+angle);gl.uniform1f(locations.tilt,dy);gl.uniform1f(locations.aspect,w/h);
 for(const [offset,zoom] of [[0,.93],[-1.7,.30],[1.7,.43]]){gl.uniform1f(locations.offset,offset);gl.uniform1f(locations.zoom,zoom);gl.drawArrays(gl.TRIANGLES,0,vertices.length/6)}
 if(!calm)raf=requestAnimationFrame(frame)}
 function start(){if(!raf)raf=requestAnimationFrame(frame)}
 canvas.onpointermove=e=>{if(document.documentElement.dataset.calm==='true')return;const r=canvas.getBoundingClientRect();dx=(e.clientX-r.left)/r.width*2-1;dy=(e.clientY-r.top)/r.height*.5;start()};
 canvas.onkeydown=e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();phase+=e.key==='ArrowLeft'?-.3:.3;start()}};
 const observer=new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;if(visible)start()});observer.observe(canvas);
 const removal=new MutationObserver(()=>{if(!canvas.isConnected)cleanup()});removal.observe(document.querySelector('main'),{childList:true});
 function cleanup(){cancelAnimationFrame(raf);observer.disconnect();removal.disconnect();document.removeEventListener('visibilitychange',start);gl.deleteBuffer(buf);gl.deleteProgram(p);gl.deleteShader(v);gl.deleteShader(f);gl.getExtension('WEBGL_lose_context')?.loseContext()}
 document.addEventListener('visibilitychange',start);
}
// Project the same faceted solids in software when GPU acceleration is unavailable.
function softwareScene(canvas){
 const ctx=canvas.getContext('2d');if(!ctx)return;
 let angle=.5,target=0,pitch=.12,last=0,raf=0,visible=false;
 const ring=i=>[Math.cos(i*Math.PI*2/7)*.48,-.05,Math.sin(i*Math.PI*2/7)*.48];
 const mesh=[];for(let i=0;i<7;i++){mesh.push([[0,1.05,0],ring(i+1),ring(i)],[[0,-.87,0],ring(i),ring(i+1)])}
 function frame(now){raf=0;if(!canvas.isConnected||!visible||document.hidden)return;
 const calm=document.documentElement.dataset.calm==='true';if(!calm)angle+=Math.min(.06,(now-last)/1000)*.34;last=now;
 const w=canvas.clientWidth,h=canvas.clientHeight,ratio=Math.min(devicePixelRatio||1,1.5);
 if(canvas.width!==Math.round(w*ratio)||canvas.height!==Math.round(h*ratio)){canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio)}
 ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,w,h);const faces=[];
 for(const [shift,scale] of [[0,1],[-.67,.33],[.64,.42]]){
 const a=angle+target+shift,c=Math.cos(a),s=Math.sin(a);
 for(const face of mesh){
 const pts=face.map(([x,y,z])=>{const X=x*c+z*s,Z=z*c-x*s,Y=y*Math.cos(pitch)-Z*Math.sin(pitch);return [(X*.95-Y*.31)*scale+shift,(X*.31+Y*.95)*scale+shift*.4+Math.sin(angle+shift)*.05,(Y*Math.sin(pitch)+Z*Math.cos(pitch))*scale]});
 const [A,B,C]=pts,u=B.map((v,i)=>v-A[i]),v=C.map((x,i)=>x-A[i]),n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],len=Math.hypot(...n);
 const normal=n.map(i=>i/len),light=Math.max(0,normal[0]*-.48+normal[1]*.72+normal[2]*.5),shine=Math.pow(Math.max(0,normal[0]*.25+normal[1]*.43+normal[2]*.86),7);
 faces.push({z:pts.reduce((k,p)=>k+p[2],0),color:'rgb('+[76+122*light+80*shine,60+138*light+78*shine,145+82*light+50*shine].map(Math.round).join(',')+')',pts:pts.map(([x,y,z])=>[w*.5+x*h*1.45/(3.6-z),h*.52-y*h*1.45/(3.6-z)])})
 }}
 for(const f of faces.sort((a,b)=>a.z-b.z)){ctx.beginPath();f.pts.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.fillStyle=f.color;ctx.fill();ctx.strokeStyle='rgba(210,210,250,.32)';ctx.lineWidth=.6;ctx.stroke()}
 if(!calm)raf=requestAnimationFrame(frame)}
 function start(){if(!raf)raf=requestAnimationFrame(frame)}
 canvas.onpointermove=e=>{if(document.documentElement.dataset.calm==='true')return;const r=canvas.getBoundingClientRect();target=(e.clientX-r.left)/r.width*1.5;pitch=(e.clientY-r.top)/r.height*.45;start()};
 canvas.onkeydown=e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();angle+=e.key==='ArrowLeft'?-.3:.3;start()}};
 const io=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;if(visible)start()});io.observe(canvas);
 const mo=new MutationObserver(()=>{if(!canvas.isConnected){cancelAnimationFrame(raf);io.disconnect();mo.disconnect();document.removeEventListener('visibilitychange',start)}});mo.observe(document.querySelector('main'),{childList:true});document.addEventListener('visibilitychange',start)
}
