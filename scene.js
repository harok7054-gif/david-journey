import {clamp,shapes,spearAt,giftAt,point,spearTiming,danceCue} from "./engine.js";
import {dancePose} from "./character.js";
import {drawMichal} from "./cinema.js";
function line(c,a,b,color,w){
  c.beginPath();c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);c.strokeStyle=color;c.lineWidth=w;c.lineCap="round";c.stroke();
}
function mark(c,x,y,text,fill,ink,size=25){
  c.save();c.textAlign="center";c.textBaseline="middle";c.font="bold "+size+"px 'Malgun Gothic',sans-serif";
  c.lineJoin="round";c.lineWidth=4;c.strokeStyle=ink;c.strokeText(text,x,y);c.fillStyle=fill;c.fillText(text,x,y);c.restore();
}
function lamp(c,x,y,r,color){
  c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill();
}
function collisionEdge(c,layer,j){
  const k=layer.getContext("2d");k.clearRect(0,0,1280,540);
  const capsules=shapes(j);
  function silhouettes(pad,color){
    for(const [a,b,r] of capsules){
      if(a.x===b.x && a.y===b.y){lamp(k,a.x,a.y,r+pad,color);continue;}
      line(k,a,b,color,2*(r+pad));
    }
  }
  silhouettes(3,"#183d47");k.globalCompositeOperation="destination-out";silhouettes(1.8,"black");k.globalCompositeOperation="source-over";
  c.drawImage(layer,0,0);k.clearRect(0,0,1280,540);silhouettes(1.6,"#c5ffed");
  k.globalCompositeOperation="destination-out";silhouettes(0,"black");k.globalCompositeOperation="source-over";c.drawImage(layer,0,0);
}
function spearPaint(c,s){
  c.save();const seg=spearAt(s);
  if(!seg?.falling){
    const a=s.age<spearTiming(s).warning ? .32 : .17;c.fillStyle="rgba(172,52,38,"+a+")";c.fillRect(s.x-26,139,52,401);
    c.save();c.beginPath();c.rect(s.x-26,139,52,401);c.clip();
    for(let y=120;y<610;y+=34)line(c,point(s.x-38,y),point(s.x+35,y-42),"rgba(255,216,125,.60)",5);
    c.restore();mark(c,s.x,159,"!","#fff0aa","#873d28",30);
  }
  if(seg){
    const {tip,tail}=seg;
    const launch=1-clamp((s.age-spearTiming(s).warning)/.24,0,1);
    if(launch>0){
      c.save();c.globalAlpha=launch;
      for(let i=0;i<9;i++){
        const a=i*2.4,d=10+(1-launch)*44;
        line(c,point(640+Math.cos(a)*d,99+Math.sin(a)*d),point(640+Math.cos(a)*(d+20),99+Math.sin(a)*(d+20)),"#ffe897",3);
      }
      c.restore();
    }
    line(c,tail,tip,"#352636",8);line(c,tail,tip,"#f5c16f",4);
    const a=Math.atan2(tip.y-tail.y,tip.x-tail.x);c.translate(tip.x,tip.y);c.rotate(a);c.beginPath();c.moveTo(2,0);c.lineTo(-14,-6);c.lineTo(-11,0);c.lineTo(-14,6);c.closePath();c.fillStyle="#f5f2db";c.strokeStyle="#342940";c.lineWidth=2;c.fill();c.stroke();
  }c.restore();
}
function danceLabel(c,x,y,label,gold=false){
  c.save();
  c.font="bold 23px 'Malgun Gothic',sans-serif";
  const w=c.measureText(label).width+42;
  c.fillStyle=gold?"#ffda86":"#192744";
  c.beginPath();c.roundRect(x-w/2,y-20,w,40,9);c.fill();
  c.fillStyle=gold?"#142440":"#fff5df";
  c.textAlign="center";c.textBaseline="middle";c.fillText(label,x,y);
  c.restore();
}

function danceTeacher(c,avatar,game,player){
  const cue=danceCue(game.beats);
  const center=867;
  const t=game.elapsed-game.cueStarted;
  // Hold the target while waiting so a child can copy it at their own pace.
  const teacher=dancePose(game.beats,t,center,game.seated);
  const glow=c.createRadialGradient(center,315,32,center,315,250);
  glow.addColorStop(0,"rgba(255,247,214,.88)");
  glow.addColorStop(.7,"rgba(255,245,207,.58)");
  glow.addColorStop(1,"rgba(255,248,215,0)");
  c.fillStyle=glow;c.fillRect(center-250,65,500,475);
  avatar.paint(c,teacher,2,game.beats,game.elapsed);
  danceLabel(c,center,106,"시범   "+cue.count+"박 · "+cue.name,true);
  danceLabel(c,372,106,"내 동작");
  for(const sign of cue.hand?[cue.hand]:[-1,1]){
    const focus=teacher[sign<0?9:10];
    c.save();
    c.lineWidth=4;c.strokeStyle="#fff5c9";
    c.shadowColor="#9b5a1e";c.shadowBlur=8;
    c.beginPath();c.arc(focus.x,focus.y,cue.move==="gather"?17:22+3*clamp(t/.24,0,1),0,Math.PI*2);c.stroke();
    c.restore();
    if(cue.move==="open" || cue.move==="gather"){
      const out=cue.move==="open";
      mark(c,center+sign*(out?175:100),focus.y+15,(out?sign:-sign)<0?"‹":"›","#ffdf89","#7f4d24",64);
    }
  }
  if(game.beats && game.elapsed-game.lastBeat<.45){
    mark(c,player[0].x,player[0].y-59,"좋아요!","#fff3af","#815321",25);
  }
}

export class Scene{
  constructor(canvas,background,character){
    this.c=canvas.getContext("2d");this.back=background;this.avatar=character;
    this.backdrop=document.createElement("canvas");this.backdrop.width=1280;this.backdrop.height=540;
    this.layer=document.createElement("canvas");this.layer.width=1280;this.layer.height=540;
  }
  draw(game,j,now){
    const c=this.c,stage=game.stage,H=this.back.height,W=this.back.width;
    // Crop and resample the chapter artwork once on each stage change.
    if(this.cachedStage!==stage){
      const sy=Math.round(H*stage/3)+1,sh=Math.round(H*(stage+1)/3)-sy-1;
      const bg=this.backdrop.getContext("2d");
      bg.clearRect(0,0,1280,540);
      bg.drawImage(this.back,0,sy,W,sh,0,0,1280,540);
      this.cachedStage=stage;
    }
    c.drawImage(this.backdrop,0,0);
    if(stage===2)drawMichal(c,game.elapsed);
    if(stage===1)for(const spear of game.spears)spearPaint(c,spear);
    if(stage===2 && game.beats<8)danceTeacher(c,this.avatar,game,j);
    c.save();if(stage===1 && game.invul>0 && Math.floor(now*12)%2===0)c.globalAlpha=.53;
    this.avatar.paint(c,j,stage,game.beats,game.elapsed);c.restore();
    if(stage===0 && game.feedback && game.feedbackTime>0){
      const t=1.45-game.feedbackTime;
      if(t<.65){
        c.save();c.globalAlpha=Math.max(0,1-t/.65);const ok=game.feedback.ok;
        const x=ok?1030:j[0].x,y=ok?185:j[0].y-32;
        for(let i=0;i<8;i++){
          const a=i*Math.PI/4,r=15+t*50;
          line(c,point(x+Math.cos(a)*r,y+Math.sin(a)*r),point(x+Math.cos(a)*(r+11),y+Math.sin(a)*(r+11)),ok?"#ffe4a2":"#ef997e",3);
        }c.restore();
      }
    }
    if(stage===1){
      collisionEdge(c,this.layer,j);
      for(const u of [j[9],j[10]]){c.beginPath();c.arc(u.x,u.y,13,0,Math.PI*2);c.strokeStyle="#f7e3a6";c.lineWidth=2.4;c.stroke();}
      if(game.gift){
        const p=giftAt(game.gift);lamp(c,p.x,p.y,21,"#164937");lamp(c,p.x,p.y,18,"#f7e7a1");
        mark(c,p.x,p.y,"♥","#b44c4a","#873c42",21);mark(c,p.x+14,p.y-15,"+","#fffadd","#1f634f",16);
      }
    }
    if(stage===2 && game.beats>=2){
      const n=game.beats*3;
      for(let i=0;i<n;i++){
        const t=(game.elapsed*(19+i%9)+i*49)%540,x=(i*97+Math.sin(t/43+i)*17)%1280;
        c.fillStyle=["#ffe08c","#f4b469","#e1edf6"][i%3];c.save();c.translate(x,t);c.rotate(t/36);c.fillRect(-2,-4,4,8);c.restore();
      }
      if(game.beats===8){
        const t=clamp(now-(this.flyStart??now),0,2.4);
        if(this.flyStart==null)this.flyStart=now;
        c.save();c.translate(j[0].x+64+t*180,j[0].y-18-t*92);c.rotate(-.2-t*.7);
        c.beginPath();c.moveTo(-42,-12);c.quadraticCurveTo(-5,13,38,-9);c.lineTo(57,33);c.quadraticCurveTo(8,12,-30,29);c.closePath();
        c.fillStyle="#526a9e";c.fill();c.strokeStyle="#273550";c.lineWidth=2.5;c.stroke();
        for(let k=0;k<3;k++)line(c,point(23,-3+k*5),point(45,6+k*5),"#fff2cf",2);c.restore();
      }else this.flyStart=null;
    } else this.flyStart=null;
  }
}

