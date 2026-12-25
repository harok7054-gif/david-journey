import {clamp,point,mix,distance} from "./engine.js";

// Front-view pivots from the approved character turnaround, in source pixels.
const forms=[
 {s:.79,j:[[282,181],[244,252],[321,252],[219,303],[346,303],[205,365],[363,365],[254,381],[307,381],[246,449],[320,449],[243,505],[327,505]],
 head:[218,127,344,231],trunk:[[243,233],[265,230],[286,238],[310,225],[335,229],[355,247],[354,268],[340,280],[326,298],[321,322],[345,421],[327,430],[285,439],[223,424],[243,341],[246,315],[238,297],[247,278]],
 colors:["#f7c55f","#795133","#4b6097"]},
 {s:.68,j:[[282,606],[238,682],[324,680],[215,743],[350,739],[199,806],[366,807],[251,796],[308,796],[243,887],[323,887],[243,945],[325,945]],
 head:[222,552,344,653],trunk:[[230,653],[261,645],[284,660],[313,645],[344,650],[358,672],[339,688],[331,720],[326,751],[346,844],[338,861],[270,869],[223,851],[240,785],[238,753],[234,722],[190,740],[196,711],[216,676]],
 colors:["#e99157","#785034","#475c93"]},
 {s:.77,j:[[282,1048],[240,1139],[326,1139],[217,1192],[351,1192],[194,1256],[372,1256],[250,1281],[312,1281],[243,1343],[321,1343],[243,1420],[328,1420]],
 head:[223,994,344,1101],colors:["#fff1cc","#bc8e46","#4c6099"]}
];
const ids=[0,5,6,7,8,9,10,11,12,13,14,15,16];
forms.forEach(f=>{const k=[];ids.forEach((id,n)=>k[id]=point(...f.j[n]));f.p=k;});
const mid=(j,a,b)=>mix(j[a],j[b],.5);
function from(a,v,refA,refB,len,aspect=1){
  let dx=(v.x-refA.x)*aspect,dy=v.y-refA.y;
  if(!Number.isFinite(dx+dy)||Math.hypot(dx,dy)<.006){dx=refB.x;dy=refB.y;}
  const d=Math.hypot(dx,dy)||1;return point(a.x+len*dx/d,a.y+len*dy/d);
}
export function rig(stage,move,live,aspect=1,seated=false,keyboard={},score=0){
  const f=forms[stage],q=f.p,s=f.s;
  const center=[245+score*17,640,372][stage]+[75,485,95][stage]*move;
  const baseHip=mid(q,11,12),floorY=[508,508,510][stage];
  const hipY=floorY-(Math.max(q[15].y,q[16].y)-baseHip.y+26)*s;
  const j=[];
  for(const i of ids)j[i]=point(center+(q[i].x-baseHip.x)*s,hipY+(q[i].y-baseHip.y)*s);
  if(live){
    const sh=mid(live,5,6),hp=mid(live,11,12);
    const neck=from(point(center,hipY),sh,hp,point(0,-1),distance(mid(q,5,6),baseHip)*s,aspect);
    const rotation=clamp(Math.atan2((live[6].y-live[5].y),(live[6].x-live[5].x)*aspect),-.61,.61);
    const half=distance(q[5],q[6])*s*.5;
    for(const side of [-1,1]){const i=side<0?5:6;j[i]=point(neck.x+side*half*Math.cos(rotation),neck.y+side*half*Math.sin(rotation));}
    const tilt=clamp(Math.atan2((live[12].y-live[11].y),(live[12].x-live[11].x)*aspect),-.4,.4);
    const hx=distance(q[11],q[12])*s/2;
    j[11]=point(center-hx*Math.cos(tilt),hipY-hx*Math.sin(tilt));j[12]=point(center+hx*Math.cos(tilt),hipY+hx*Math.sin(tilt));
    const bones=[[5,7],[6,8],[7,9],[8,10],...(seated?[]:[[11,13],[12,14],[13,15],[14,16]])];
    for(const [a,b] of bones)j[b]=from(j[a],live[b],live[a],point(q[b].x-q[a].x,q[b].y-q[a].y),distance(q[a],q[b])*s,aspect);
    if(stage===2 && !seated){
      // The projected thigh shortens as a knee moves toward the camera.
      const torsoHeight=Math.max(.08,hp.y-sh.y);
      for(const k of [0,1]){
        const knee=13+k,ankle=15+k;
        const rise=(live[14-k].y-live[knee].y)/torsoHeight;
        const footRise=(live[16-k].y-live[ankle].y)/torsoHeight;
        if(rise<=.06 || footRise<=.04)continue;
        const amount=clamp((rise+footRise-.1)/.55,0,1);
        const sign=k===0?-1:1;
        const lifted=point(j[11+k].x+sign*42,hipY-5);
        j[knee]=mix(j[knee],lifted,amount);
        j[ankle]=mix(j[ankle],point(lifted.x-sign*5,hipY+57),amount);
      }
    }
  }else{
    const sway=keyboard.sway||0;
    for(const i of [5,6]){j[i].x+=sway*12;j[i].y+=sway*(i===5?5:-5);}
    for(const [side,arm,elbow,wrist] of [[-1,5,7,9],[1,6,8,10]]){
      const raised=keyboard[side<0?"left":"right"],a=j[arm];
      if(raised){j[elbow]=point(a.x+side*37,a.y-22);j[wrist]=point(a.x+side*55,a.y-64);}
      else if(sway){j[elbow]=point(a.x+side*29+sway*23,a.y+17);j[wrist]=point(a.x+side*38+sway*58,a.y-7);}
    }
  }
  const neck=mid(j,5,6),hip=mid(j,11,12),srcNeck=mid(q,5,6),len=(srcNeck.y-q[0].y)*s;
  const v=point(neck.x-hip.x,neck.y-hip.y),l=Math.hypot(v.x,v.y)||1;
  j[0]=point(neck.x+v.x/l*len,neck.y+v.y/l*len);
  return j;
}
// One stride per distance covered. Both keyboard motion and the smoothed
// camera pose enter here, before the same joints go to the renderer and game.
// Positions are normalized to a 485 px half-field. Rate-limit only Saul's
// lateral movement. Reaching, camera lock and dance signals remain immediate.
export class CourtPosition {
  constructor(){this.x=0;}
  step(dt,direction,target=null){
    const delta=target==null?direction*.75*dt:clamp(target-this.x,-dt,dt);
    this.x=clamp(this.x+delta,-1,1);
    return this.x;
  }
}
const stride=174;
function bentKnee(hip,foot,dir){
  const dx=foot.x-hip.x,dy=foot.y-hip.y,len=Math.max(1,Math.hypot(dx,dy));
  const reach=clamp((len*len+62*62-40*40)/(2*len),0,62);
  const bend=Math.sqrt(Math.max(0,62*62-reach*reach))*dir;
  return point(hip.x+(dx*reach+dy*bend)/len,hip.y+(dy*reach-dx*bend)/len);
}
export class DodgeMotion {
  constructor(){this.reset();}
  reset(){this.x=null;this.speed=0;this.turn=0;this.phase=0;}
  apply(j,dt,controls={},live=false){
    const hip=mid(j,11,12),neck=mid(j,5,6);
    const dx=this.x==null?0:hip.x-this.x;
    this.x=hip.x;
    if(dt<=0)return j;
    // A single noisy camera sample may move a marker, but should not flip the sprite.
    const velocity=clamp(dx/dt,-750,750);
    const smooth=1-Math.exp(-dt/.047);
    this.speed+=(velocity-this.speed)*smooth;
    const speed=live?this.speed:velocity;
    const walking=Math.abs(speed)>(live?44:8);
    const target=walking?Math.sign(speed)*clamp(.45+Math.abs(speed)/345,0,1):0;
    const rate=target?14:8;
    this.turn+=clamp(target-this.turn,-rate*dt,rate*dt);
    if(walking)this.phase=(this.phase+Math.min(Math.abs(dx),dt*750)/stride)%1;
    const amount=Math.abs(this.turn),dir=Math.sign(this.turn);
    if(amount<.005)return j;
    const phase=this.phase,beat=Math.sin(phase*4*Math.PI);
    const dip=amount*(7+beat*4);
    // Lean into the step without changing the player's lateral position.
    const tilt=clamp((neck.x-hip.x)*.28,-9,9)+dir*13;
    const center=point(hip.x+tilt,hip.y+dip-77);
    const head=point(center.x+dir*11,center.y-49);
    j[0]=mix(j[0],head,amount);
    const reaches=[];
    for(let k=0;k<2;k++){
      const side=k?1:-1;
      const u=(phase+k*.5)%1;
      // A planted sandal travels backwards relative to the hips at exactly
      // ground speed. The other foot lifts and swings through for the next step.
      const stance=.43,flight=clamp((u-stance)/(1-stance),0,1);
      const run=u<stance?.5-u/stance:-.5+.5*(1-Math.cos(Math.PI*flight));
      const lift=Math.sin(Math.PI*flight);
      const foot=point(hip.x+dir*stride*stance*run+side*4,490-30*lift);
      const pivot=point(hip.x+side*5,hip.y+dip);
      const knee=bentKnee(pivot,foot,dir);
      const legWeight=live && !controls.seated && j[15+k].y<hip.y+65 ? 0 : amount;
      j[11+k]=mix(j[11+k],pivot,amount);
      j[13+k]=mix(j[13+k],knee,legWeight);
      j[15+k]=mix(j[15+k],foot,legWeight);
      const shoulder=j[5+k],elbow=j[7+k],hand=j[9+k];
      const raised=live ? hand.y<shoulder.y+39 || Math.abs(hand.x-shoulder.x)>38 :
        !!controls[k?"right":"left"];
      reaches.push(raised);
      const root=point(center.x+side*6,center.y+side*3);
      j[5+k]=mix(shoulder,root,amount);
      // Deliberate reaches always win, including the instant a heart is caught.
      if(raised)continue;
      const swing=-Math.cos(2*Math.PI*(u+.035));
      const angle=.96*swing-.23,fore=.56*swing+1.05;
      const bend=point(root.x+dir*Math.sin(angle)*39,root.y+Math.cos(angle)*39);
      const palm=point(bend.x+dir*Math.sin(fore)*39,bend.y+Math.cos(fore)*39);
      j[7+k]=mix(elbow,bend,amount);
      j[9+k]=mix(hand,palm,amount);
    }
    j.travel={dir,amount,phase,reaches};
    return j;
  }
}

// Animate a second, independent David as a mirror-facing dance teacher.
// The planted foot stays still. Opposite shoulders and hips counterbalance each other.
export function danceRig(move,side,amount,center=866,seated=false){
  const j=rig(2,0,null);
  const a=clamp(amount,0,1),d=side*a;
  const lead=side<0?0:1;
  const hipSwing={hip:38,knee:-12,step:9,reach:-25}[move]??0;
  const lean={hip:-17,knee:-10,step:12,reach:20,lean:40,wing:-6,sweep:14}[move]??0;
  const bounce=seated?0:Math.sin(a*Math.PI)*7;
  const hipShift=seated?0:hipSwing*d;
  const origin=mid(j,11,12);
  for(const p of j)if(p)p.x+=center-origin.x;
  for(const i of [11,12]){
    j[i].x+=hipShift;
    j[i].y+=bounce+(i===11?1:-1)*d*(move==="hip"?10:4);
  }
  for(const i of [0,5,6]){
    j[i].x+=hipShift+lean*d;
    j[i].y+=bounce+(i===0?0:i===5?-1:1)*d*(move==="lean"?16:6);
  }
  for(let k=0;k<2;k++){
    const sign=k===0?-1:1,active=lead===k;
    const arm=j[5+k],hip=j[11+k],ankle=j[15+k];
    if(move==="step" && active){
      ankle.x+=d*84;
      ankle.y-=Math.sin(a*Math.PI)*20;
    }
    if(move==="knee" && active){
      ankle.x+=d*39;
      ankle.y-=a*55;
      j[13+k]=point(hip.x+sign*(7+50*a),hip.y+48-58*a);
    }else{
      j[13+k]=mix(hip,ankle,.48);
      j[13+k].x+=sign*(3+bounce*.9);
    }
    // Each move has its own arm line, including a seated routine.
    let elbow=point(sign*32,30),wrist=point(sign*53,73);
    if(move==="hip"){
      elbow=point(sign*45,23);wrist=point(sign*13,57);
    }else if(move==="sweep"){
      elbow=point(side*32+sign*13,26);wrist=point(side*88-sign*19,11);
    }else if(move==="reach" && active){
      elbow=point(sign*36,-29);wrist=point(sign*67,-70);
    }else if(move==="wing" && active){
      elbow=point(sign*48,-9);wrist=point(sign*12,-29);
    }else if((move==="knee" && !active) || (move==="step" && active)){
      elbow=point(sign*43,5);wrist=point(sign*52,-43);
    }else if(move==="lean" || move==="step"){
      elbow=point(sign*43,8);wrist=point(sign*85,-4);
    }else if(move==="knee" || move==="reach"){
      elbow=point(sign*46,24);wrist=point(sign*18,54);
    }
    j[7+k]=mix(point(arm.x+sign*20,arm.y+40),point(arm.x+elbow.x,arm.y+elbow.y),a);
    j[9+k]=mix(point(arm.x+sign*30,arm.y+87),point(arm.x+wrist.x,arm.y+wrist.y),a);
  }
  return j;
}
function stroke(c,a,b,width,color){c.strokeStyle=color;c.lineWidth=width;c.lineCap="round";c.beginPath();c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);c.stroke();}
function poly(c,pts,fill,outline="#291e1a",line=2.5){
  c.beginPath();pts.forEach((p,i)=>i?c.lineTo(p.x,p.y):c.moveTo(p.x,p.y));c.closePath();c.fillStyle=fill;c.fill();if(outline){c.lineJoin="round";c.lineWidth=line;c.strokeStyle=outline;c.stroke();}
}
function cutout(sheet,rect){
  const [x,y,x2,y2]=rect,w=x2-x,h=y2-y,canvas=document.createElement("canvas");canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext("2d");ctx.drawImage(sheet,x,y,w,h,0,0,w,h);
  const im=ctx.getImageData(0,0,w,h),a=im.data,seen=new Uint8Array(w*h),queue=[];
  function add(i){
    if(i<0 || i>=seen.length || seen[i])return;
    seen[i]=1;const p=i*4,lo=Math.min(a[p],a[p+1],a[p+2]),hi=Math.max(a[p],a[p+1],a[p+2]);
    if(lo<222 || hi-lo>20)return;
    a[p+3]=0;queue.push(i);
  }
  for(let t=0;t<w;t++){add(t);add((h-1)*w+t);}
  for(let t=0;t<h;t++){add(t*w);add(t*w+w-1);}
  for(let k=0;k<queue.length;k++){
    const i=queue[k];if(i%w)add(i-1);if(i%w<w-1)add(i+1);add(i-w);add(i+w);
  }
  ctx.putImageData(im,0,0);return canvas;
}
// Side view of David on the run. The profile and sandal come from the same
// character sheet as the front view. The mantle trails behind the shoulders.
function runningDavid(c,actor,j,hip,axial){
  const {dir,phase,amount,reaches}=j.travel;
  const far=dir===1?1:0,near=1-far,outline="#231c26";
  const swing=Math.sin(4*Math.PI*phase);
  const p=point;
  function path(vertices,fill,width=2){poly(c,vertices.map(([x,y])=>p(x,y)),fill,outline,width);}
  function segment(a,b,r,color){
    stroke(c,a,b,r+4,outline);
    stroke(c,a,b,r,color);
  }
  function leg(k){
    const a=j[11+k],b=j[13+k],d=j[15+k],front=k===near;
    segment(a,b,21,front?"#f6c795":"#c48b66");
    segment(b,d,15,front?"#f8edd2":"#c5ae94");
    const angle=Math.atan2(b.x-d.x,d.y-b.y);
    c.save();c.translate(d.x,d.y);c.rotate(angle);
    const length=distance(b,d);
    for(let i=1;i<=4;i++){
      const y=-length*i/5;
      stroke(c,p(-7,y-2),p(7,y+2),1.4,"#917460");
    }
    c.restore();
    c.save();c.translate(d.x,d.y);
    c.rotate(dir*clamp((490-d.y)/56,0,.57));
    c.scale(-dir*.63,.64);
    c.drawImage(actor.profileShoe,-68,-15);
    c.restore();
  }
  function arm(k){
    const a=j[5+k],b=j[7+k],d=j[9+k],skin=k===near?"#ffd5a1":"#dea577";
    segment(a,b,17,skin);
    segment(a,mix(a,b,.53),24,k===near?"#f49553":"#c66b43");
    segment(b,d,14,skin);
    segment(mix(b,d,.54),mix(b,d,.77),15,"#895336");
    c.save();c.translate(d.x,d.y);c.rotate(Math.atan2(d.y-b.y,d.x-b.x)-Math.PI/2);
    c.scale(.5,.5);
    const r=actor.handRects[k];
    c.drawImage(actor.hands[k],r[0]-(k?362:207),r[1]-365);c.restore();
  }
  c.save();c.translate(hip.x,hip.y);c.rotate(axial);c.scale(-dir,1);
  const tail=59+24*amount+5*swing;
  path([[-11,-90],[22,-88],[38,-64],[tail-7,-26],[tail,29+5*swing],[tail-14,25],[tail-22,39],[23,24],[2,-6]],"#344a7e");
  path([[15,-78],[35,-60],[tail-8,12],[44,-3]],"#566da0",1);
  for(const y of [0,7])stroke(c,p(tail-27,-16+y),p(tail-2,1+y),3.5,"#f8e3b7");
  c.restore();
  leg(far);leg(near);
  if(!reaches[far])arm(far);
  c.save();c.translate(hip.x,hip.y);c.rotate(axial);c.scale(-dir,1);
  path([[-23,-43],[19,-39],[31,40+swing*3],[14,43],[-5,40],[-35,41]],"#ed9456");
  path([[0,-4],[19,-4],[29,40],[15,39]],"#cc6a40",1);
  stroke(c,p(-13,3),p(-19,31),1.6,"#b8623d");
  path([[-18,-88],[17,-84],[23,-52],[20,-23],[28,2],[-27,1],[-24,-45],[-30,-61]],"#945d3c");
  path([[-24,-52],[-12,-63],[-5,-11],[-23,-6]],"#ae7549",1);
  for(const y of [-43,-26]){
    path([[-26,y],[21,y-1],[21,y+6],[-27,y+7]],"#533527",1.4);
    path([[-26,y-2],[-18,y-2],[-18,y+8],[-26,y+8]],"#efb94e",1.5);
  }
  path([[-19,-104],[14,-104],[14,-83],[-16,-80]],"#ffd0a1");
  path([[-31,-62],[-24,-78],[-5,-95],[24,-88],[40,-72],[30,-63],[5,-75],[-15,-68],[-30,-55]],"#50699c");
  stroke(c,p(-19,-77),p(0,-87),3,"#809acc");
  c.restore();
  if(reaches[far])arm(far);
  arm(near);
  c.save();c.translate(j[0].x,j[0].y);c.rotate(axial*.6-dir*.055);c.scale(-dir*.68,.68);
  c.drawImage(actor.profile,-63,-53);c.restore();
}

export class Character {
  constructor(sheet){
    this.sheet=sheet;this.heads=forms.map(f=>cutout(sheet,f.head));
    this.profile=cutout(sheet,[516,553,649,647]);
    this.profileShoe=cutout(sheet,[524,929,620,981]);
    this.handRects=[[191,362,227,413],[344,359,380,413]];
    this.hands=this.handRects.map(r=>cutout(sheet,r));
    this.shoeRects=[[200,492,265,537],[305,492,372,537]];
    this.shoes=this.shoeRects.map(r=>cutout(sheet,r));
  }
  paint(c,j,stage,beats=0,clock=0){
    const f=forms[stage],q=f.p,s=f.s,ink="#291e1a",skin="#fbd6a6",shade="#ce9868";
    const neck=mid(j,5,6),hip=mid(j,11,12),srcHip=mid(q,11,12);
    const axial=Math.atan2(neck.x-hip.x,hip.y-neck.y);
    const loc=(x,y)=>point(x,y);
    const bone=(a,b,w,fill)=>{stroke(c,a,b,w+4,ink);stroke(c,a,b,w,fill);};
    const limb=(a,b,end,w,fill)=>bone(mix(a,b,.03),mix(a,b,end),w,fill);
    const fabric=(vertices,offset=0)=>{
      c.save();c.translate(0,offset);c.beginPath();
      vertices.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();c.clip();
      c.drawImage(this.sheet,170,1088,222,329,170,1088,222,329);c.restore();
    };
    c.save();
    c.fillStyle="rgba(42,34,48,.24)";c.beginPath();c.ellipse(hip.x,Math.min(525,Math.max(j[15].y,j[16].y)+14),55,7,0,0,2*Math.PI);c.fill();
    if(stage===1 && j.travel?.amount>=.46){
      runningDavid(c,this,j,hip,axial);
      c.restore();
      return;
    }
    function aligned(fn){c.save();c.translate(hip.x,hip.y);c.rotate(axial);c.scale(s,s);c.translate(-srcHip.x,-srcHip.y);fn();c.restore();}
    if(stage===1 || (stage===2 && beats<8))aligned(()=>{
      const drift=stage===2?beats*7+Math.sin(clock*5)*(beats+2):8;
      const x=srcHip.x,y=srcHip.y;
      poly(c,[loc(x-55,y-133),loc(x+49,y-128),loc(x+60+drift,y+53-drift*.5),loc(x+29+drift,y+91-drift),loc(x-55+drift*.25,y+68)],f.colors[2]);
      for(let k=0;k<3;k++)stroke(c,loc(x+26+drift,y+79-drift-k*8),loc(x+58+drift,y+53-drift*.5-k*8),4,"#fff0c8");
    });
    for(const [a,b,d,sgn] of [[11,13,15,-1],[12,14,16,1]]){
      bone(j[a],j[b],22,skin);bone(j[b],j[d],16,stage===1?"#f6e7c6":skin);
      if(stage===1)for(let n=1;n<=4;n++){const p=mix(j[b],j[d],n/5);stroke(c,loc(p.x-6,p.y+2),loc(p.x+7,p.y-2),1.6,"#8c795e");}
      const ankle=j[d];
      const shoe=sgn<0?0:1,rect=this.shoeRects[shoe],anchor=shoe===0?243:327;
      c.save();c.translate(ankle.x,ankle.y);c.rotate(Math.max(-.37,Math.min(.37,(ankle.x-j[b].x)/52)));
      c.scale(s*.88,s*.88);c.drawImage(this.shoes[shoe],rect[0]-anchor,rect[1]-505);c.restore();
    }
    for(const [a,b,d] of [[5,7,9],[6,8,10]]){
      bone(j[a],j[b],18,skin);bone(j[b],j[d],14,skin);limb(j[a],j[b],stage===2?.80:.52,stage===2?29:24,f.colors[0]);
      limb(mix(j[b],j[d],.64),j[d],.50,15,stage===2?"#f2cb71":"#9a683d");
      const palm=mix(j[b],j[d],1.09);bone(j[d],palm,14,skin);
      stroke(c,loc(palm.x-2,palm.y),loc(palm.x+3,palm.y+3),1.25,shade);
      if(stage===2){
        const end=mix(j[b],j[d],.42),mag=distance(j[a],end)||1,px=-(end.y-j[a].y)/mag,py=(end.x-j[a].x)/mag;
        const edge=(p,d)=>loc(p.x+px*d,p.y+py*d);
        poly(c,[edge(j[a],-9),edge(end,-18),edge(end,18),edge(j[a],9)],"#fff0cf");
        const hem=mix(j[a],end,.87);
        stroke(c,edge(hem,-16),edge(hem,16),1.8,"#b9915c");
      }
    }
    aligned(()=>{
      if(stage<2){
        c.save();c.beginPath();f.trunk.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();c.clip();
        const y=f.trunk[0][1]-15,bottom=Math.max(...f.trunk.map(p=>p[1]))+4;
        c.drawImage(this.sheet,180,y,194,bottom-y,180,y,194,bottom-y);c.restore();
      }else{
        poly(c,[loc(238,1115),loc(266,1098),loc(309,1098),loc(334,1117),loc(323,1200),loc(360,1398),loc(317,1410),loc(268,1412),loc(209,1400),loc(239,1200)],"#fff0cb");
        poly(c,[loc(241,1212),loc(324,1204),loc(325,1220),loc(236,1228)],"#e7b74e");
        poly(c,[loc(297,1212),loc(314,1210),loc(325,1327),loc(302,1338)],"#f4c75a");
        stroke(c,loc(246,1289),loc(232,1390),2,"#bda27f");
        fabric([[249,1176],[272,1170],[301,1166],[321,1157],[325,1178],[325,1208],[332,1270],[343,1338],[359,1397],[352,1407],[319,1411],[290,1414],[255,1412],[215,1406],[210,1401],[221,1346],[232,1273],[239,1226],[241,1192]]);
        if(beats<8){
          const drop=Math.max(0,beats-5)*13;
          fabric([[181,1196],[185,1160],[199,1138],[201,1116],[221,1109],[230,1097],[249,1091],[266,1096],[281,1104],[300,1097],[312,1093],[327,1097],[345,1106],[354,1119],[368,1139],[363,1151],[340,1148],[314,1157],[291,1165],[261,1170],[237,1179],[207,1186]],drop);
        }
      }
    });
    if(stage===2){
      // Bring a lifted knee and sandal forward, in front of the robe.
      for(const [side,knee,ankle] of [[0,13,15],[1,14,16]]){
        const lift=hip.y+44-j[knee].y;
        if(lift<13 || j[ankle].y>hip.y+95)continue;
        const leg=mix(hip,j[knee],.40);
        bone(j[knee],j[ankle],17,skin);
        bone(leg,j[knee],32,"#f9e8bd");
        const rect=this.shoeRects[side];
        c.save();
        c.translate(j[ankle].x,j[ankle].y);
        c.rotate(side===0?-.28:.28);
        c.scale(s*.88,s*.88);
        c.drawImage(this.shoes[side],rect[0]-(side===0?243:327),rect[1]-505);
        c.restore();
      }
    }
    // Forearms cross in front of the tunic when a participant folds or raises their arms.
    for(const [side,elbow,wrist] of [[0,7,9],[1,8,10]]){
      const a=j[elbow],b=j[wrist],angle=Math.atan2(b.y-a.y,b.x-a.x)-Math.PI/2;
      bone(mix(a,b,stage===2?.36:.04),b,13,skin);limb(mix(a,b,.63),b,.58,15,stage===2?"#dfb761":"#94663d");
      const rect=this.handRects[side],anchor=side===0?207:362;
      c.save();c.translate(b.x,b.y);c.rotate(angle);c.scale(s*.75,s*.75);
      c.drawImage(this.hands[side],rect[0]-anchor,rect[1]-365);c.restore();
    }
    const hh=this.heads[stage],[x,y]=f.head;
    c.save();c.translate(j[0].x,j[0].y);c.rotate(axial*.8);c.scale(s,s);c.drawImage(hh,x-q[0].x,y-q[0].y);
    if(stage===0 && j.reading>.12){
      // The smile is centred at (285, 206) in the front head art.
      c.translate(3,24);
      c.fillStyle="#652d28";c.strokeStyle=ink;c.lineWidth=1.4;
      c.beginPath();c.moveTo(-10,-1);c.quadraticCurveTo(0,2,10,-1);
      c.quadraticCurveTo(0,4+j.reading*15,-10,-1);c.fill();c.stroke();
      c.fillStyle="#fff2dd";c.beginPath();c.ellipse(0,1,6,1,0,0,Math.PI*2);c.fill();
    }
    c.restore();c.restore();
  }
}

