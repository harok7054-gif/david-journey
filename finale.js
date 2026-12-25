// Coordinates use the same 1280 x 624 frame as the stage intros.
// Analytic trajectories make the bursts independent of the display refresh rate.
const palette=["#ffd56e","#69e4ff","#ff88b0","#7ffbd9","#ff9963","#d0adff"];
const circle=Math.PI*2;
const fract=x=>x-Math.floor(x);
const seed=i=>fract(Math.sin(i*43.17+11.6)*1359.7);
function spark(c,x,y,r){
  c.beginPath();
  for(let k=0;k<8;k++){
    const a=k*Math.PI/4,len=k%2?r*.3:r;
    c.lineTo(x+Math.cos(a)*len,y+Math.sin(a)*len*1.4);
  }
  c.closePath();c.fill();
}
function shell(c,i,t){
  if(t<-.45 || t>1.88)return;
  const x=[179,1084,293,969,120,1162,390,872][i%8]+(seed(i)-.5)*80;
  const y=90+seed(2*i+3)*246,primary=palette[i%palette.length];
  c.lineCap="round";
  if(t<0){
    const f=-t/.45;
    c.strokeStyle=primary;c.lineWidth=2;c.globalAlpha=1-f;
    c.beginPath();c.moveTo(x,y+f*f*520);c.lineTo(x,y+(f+.11)**2*520);c.stroke();
    c.fillStyle="#fffbd0";spark(c,x,y+f*f*520,5);
    return;
  }
  const a=Math.min(1,(1.88-t)*1.04);
  const radius=154+seed(i+3)*100;
  const glow=c.createRadialGradient(x,y,0,x,y,104);
  glow.addColorStop(0,primary);glow.addColorStop(1,primary+"00");
  c.globalAlpha=.42*Math.exp(-t*4);
  c.fillStyle=glow;c.fillRect(x-104,y-104,208,208);
  const head=1-Math.exp(-1.9*t),tail=1-Math.exp(-1.9*Math.max(0,t-.14));
  for(let k=0;k<78;k++){
    const theta=(k/78+.025*seed(k+i))*circle;
    const scale=radius*(k%3===0?.55:.86+.14*seed(80*i+k));
    const dx=scale*Math.cos(theta),dy=scale*Math.sin(theta);
    const u=x+dx*head,v=y+dy*head+t*t*52;
    const color=k%3===0?"#fff5be":primary;
    c.globalAlpha=a*(.46+.54*seed(k+i));
    c.strokeStyle=color;c.lineWidth=1.2+seed(2*k)*1.3;
    c.beginPath();c.moveTo(x+dx*tail,y+dy*tail+Math.max(0,t-.14)**2*52);
    c.lineTo(u,v);c.stroke();
    c.fillStyle=color;
    if(k%6===0)spark(c,u,v,3.2+2*Math.cos(t*9+k));
    else c.fillRect(u-1.5,v-1.5,3,3);
  }
}
export class Finale {
  constructor(canvas){this.canvas=canvas;}
  start(){
    this.elapsed=0;this.last=-1;
    this.still=globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    this.frame(this.still?2.2:.42);
  }
  advance(delta){
    if(this.still || this.elapsed>=10)return;
    this.elapsed=Math.min(10,this.elapsed+delta);
    const index=Math.floor(this.elapsed*30);
    if(index===this.last)return;
    this.last=index;
    this.frame(.42+this.elapsed);
  }
  frame(t){
    const c=this.canvas.getContext("2d");
    c.clearRect(0,0,1280,624);
    c.save();
    for(let i=0;i<88;i++){
      c.globalAlpha=.45+.3*Math.sin(t*3+i);
      c.fillStyle="#fff6d1";spark(c,1280*seed(i+2),624*seed(i*3),1+3*seed(i+80));
    }
    // Overlapping pairs keep both sides of the result card active.
    for(let i=0;i<28;i++)shell(c,i,t-.75*Math.floor(i/2)-.14*(i%2));
    for(let k=0;k<126;k++){
      const y=((seed(k)*750+t*(64+seed(2*k)*88))%750)-60;
      const x=1280*seed(k+160)+30*Math.sin(k+t*2.2);
      c.save();c.translate(x,y);c.rotate(k+t*2.5);
      c.globalAlpha=.88;c.fillStyle=palette[k%6];
      c.fillRect(-4,-2,9,5*Math.cos(k+t*4));c.restore();
    }
    c.restore();
  }
}
