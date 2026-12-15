import {clamp,shapes,spearAt,giftAt,point} from "./engine.js";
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
  if(s.age<2.6){
    const a=s.age<1?.30:.13;c.fillStyle="rgba(172,52,38,"+a+")";c.fillRect(s.x-26,139,52,401);
    c.save();c.beginPath();c.rect(s.x-26,139,52,401);c.clip();
    for(let y=120;y<610;y+=34)line(c,point(s.x-38,y),point(s.x+35,y-42),"rgba(255,216,125,.60)",5);
    c.restore();mark(c,s.x,159,"!","#fff0aa","#873d28",30);
  }
  if(seg){
    const {tip,tail}=seg;line(c,tail,tip,"#352636",8);line(c,tail,tip,"#f5c16f",4);
    const a=Math.atan2(tip.y-tail.y,tip.x-tail.x);c.translate(tip.x,tip.y);c.rotate(a);c.beginPath();c.moveTo(2,0);c.lineTo(-14,-6);c.lineTo(-11,0);c.lineTo(-14,6);c.closePath();c.fillStyle="#f5f2db";c.strokeStyle="#342940";c.lineWidth=2;c.fill();c.stroke();
  }c.restore();
}
export class Scene{
  constructor(canvas,background,character){
    this.c=canvas.getContext("2d");this.back=background;this.avatar=character;
    this.layer=document.createElement("canvas");this.layer.width=1280;this.layer.height=540;
  }
  draw(game,j,now){
    const c=this.c,stage=game.stage,H=this.back.height,W=this.back.width;
    const sy=Math.round(H*stage/3)+1,sh=Math.round(H*(stage+1)/3)-sy-1;
    c.clearRect(0,0,1280,540);c.drawImage(this.back,0,sy,W,sh,0,0,1280,540);
    if(stage===1 && game.spear)spearPaint(c,game.spear);
    if(stage===2){
      const preferred=game.lastSide===0?-1:-game.lastSide;
      for(const dir of [-1,1]){
        const x=372+dir*171;c.save();c.globalAlpha=preferred===dir?.9:.35;
        mark(c,x,319,dir<0?"‹":"›","#ffdc85","#835b41",67);c.restore();
      }
    }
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

