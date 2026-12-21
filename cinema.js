import {scenes} from "./drama.js";

// Original layered portraits. All coordinates are relative to the nose bridge.
// The envelopes are the strengths of the Korean takes in 40 ms windows.
const envelopes=["00000000000000212979996539933879983110000000079998863263592228526994700000002299532996997422100000012999999833110000000000000", "00000000000000111999949999952100000089945919983322669996974999230002400000002799939944233199953233139994999999999986210000000","00000000000099999997599999720000049954999830002799999920000000028975999720016959999899999924899999699798975100000000000000000"];
const unit=x=>Math.min(1,Math.max(0,x));
const out=x=>1-(1-unit(x))**3;
const ink="#1a1020",black="#120e1c",cream="#fff4d3";
function gradient(c,x,y,u,v,...colors){
  const g=c.createLinearGradient(x,y,u,v);
  colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));
  return g;
}
function draw(c,d,fill,edge=ink,w=4){
  const path=new Path2D(d);
  if(fill){c.fillStyle=fill;c.fill(path);}
  if(edge){c.lineWidth=w;c.strokeStyle=edge;c.stroke(path);}
}
function oval(c,x,y,rx,ry,col,edge,w=2){
  c.beginPath();c.ellipse(x,y,rx,ry,0,0,Math.PI*2);c.fillStyle=col;c.fill();
  if(edge){c.lineWidth=w;c.strokeStyle=edge;c.stroke();}
}
function sides(c,paint){
  for(const dir of [-1,1]){c.save();c.scale(dir,1);paint(dir);c.restore();}
}
function jewel(c,x,y,r,saul){
  c.save();c.translate(x,y);c.scale(r/20,r/20);
  oval(c,0,0,22,24,"#b76c2a",ink,3);
  oval(c,0,-2,19,21,"#ffe8a0","#ffbf3c");
  draw(c,"M0 -19 L14 -6 11 9 0 16 -11 9 -14 -6 Z",saul?"#5f1027":"#c87b1c","#752b24",2);
  draw(c,"M0 -17 L8 -7 0 9 -12 -5 Z",saul?"#ed3741":"#ffcf48",null);
  draw(c,"M0 -17 L-2 -6 -11 -5 Z",cream,null);
  c.restore();
}
function regalia(c,saul,sway){
  const gold=gradient(c,-155,0,155,0,"#803615","#f1a32c","#fff6b7","#ffb533","#af4e1d","#ffdf6c");
  if(saul){
    draw(c,"M-149 -76 L-170 -175 -112 -135 -86 -192 -43 -151 0 -218 46 -151 90 -191 111 -137 167 -174 147 -77 Q0 -126 -149 -76Z",gold,ink,6);
    draw(c,"M-151 -87 Q0 -147 151 -87 L149 -66 Q0 -111 -149 -66Z","#ab5521",ink,3);
    draw(c,"M-148 -81 Q0 -132 148 -81 L147 -69 Q0 -115 -147 -69Z",gold,null);
    sides(c,()=>{
      draw(c,"M8 -183 L46 -131 87 -169 86 -148 73 -125 20 -131Z","#ad5021",null);
      draw(c,"M53 -132 L87 -172 82 -147Z","#fff2a1",null);
      draw(c,"M106 -125 L157 -161 130 -112Z","#85411d",null);
      jewel(c,87,-130,14,false);
      oval(c,140,-111,6,7,ink);
      oval(c,140,-112,5,6,"#fdf4ad");
    });
    jewel(c,0,-149,35,true);
  }else{
    c.save();c.translate(0,-167);c.rotate(sway*.05);
    draw(c,"M-32 13 Q-58 -73 42 -73 Q162 -85 199 57 Q136 -17 98 12 Q59 -23 32 19Z","#8c2925",ink,6);
    draw(c,"M-27 -23 Q39 -126 168 -14 Q91 -52 71 -26 L62 -41 54 -22 37 -31 28 -14 4 -24 Z","#f66435",null);
    c.restore();
    draw(c,"M-151 -34 Q-159 -201 -7 -202 Q147 -200 153 -38 L91 -81 -78 -87Z",gradient(c,-80,-178,0,-46,"#ffdc7e","#bf702f","#60302b"),ink,6);
    draw(c,"M-127 -76 Q-101 -188 -25 -189 Q-75 -163 -70 -79Z","#fde298",null);
    draw(c,"M-22 -193 Q-43 -159 -31 -83 L36 -84 Q36 -173 20 -195Z",gold,ink,4);
    draw(c,"M-155 -102 Q0 -141 155 -102 L150 -57 Q0 -96 -151 -56Z",gold,ink,6);
    draw(c,"M-148 -96 Q0 -132 148 -96",null,"#fffab8",4);
    sides(c,()=>{
      for(let i=0;i<4;i++)oval(c,47+30*i,-96+i*4,5,6,cream,"#7e421c");
      draw(c,"M131 -71 L155 -80 166 42 127 93 113 63Z",gold,ink,5);
      draw(c,"M145 -59 L153 36 126 75 135 20Z","#8d401b",null);
    });
    jewel(c,0,-100,25,false);
  }
}
function cloak(c,saul,t){
  const red=saul?"#7b1831":"#a8321b";
  const light=saul?"#d85145":"#fd7134";
  const gold=gradient(c,0,171,0,360,"#ffee9e","#c7752f","#733124","#d4883a");
  c.save();c.translate(0,Math.sin(5*t)*4);
  draw(c,"M-566 465 Q-496 233 -329 202 Q-199 139 -137 88 L145 95 Q221 140 344 214 Q477 244 556 465Z",red,ink,8);
  draw(c,"M-182 95 Q-121 252 186 105 L267 463 -230 465Z",saul?"#271629":"#633b32",ink,6);
  if(!saul){
    for(let r=0;r<5;r++)for(let k=-3;k<=3;k++){
      c.save();c.translate(k*61+(r%2)*28,187+r*53);
      draw(c,"M-31 0 L32 0 29 49 Q0 89 -29 49Z",gold,ink,3);
      draw(c,"M-24 13 L-21 48 -7 57 -17 43Z",cream,null);
      c.restore();
    }
  }
  sides(c,()=>{
    draw(c,"M100 88 Q291 114 452 294 Q344 226 238 240 L367 279 Q219 258 95 203Z",red,ink,6);
    draw(c,"M146 133 Q252 144 375 247 Q274 186 206 202Z",light,null);
    draw(c,"M208 231 Q320 317 437 387 L283 321 343 388 Q234 332 194 268Z","#4b1725",null);
    jewel(c,202,223,41,saul);
    draw(c,"M173 237 Q90 290 0 284",null,"#f7c16a",5);
  });
  draw(c,"M-92 25 L-122 145 Q-83 235 -6 248 Q88 206 122 147 L90 24Z","#9a452e",ink,5);
  c.restore();
}
function face(c,saul,t,mouth,anger){
  const skin=saul?"#ed9965":"#e8904e",lit=saul?"#ffd79a":"#ffbb73";
  const shadow=saul?"#a3423c":"#9e4126",hair=saul?"#352439":"#231b25";
  const edge=saul?"#8876ac":"#e88648";
  const p=(...args)=>draw(c,...args);
  const sway=Math.sin(t*4.5);
  c.save();c.translate(0,4*sway+anger*8);c.rotate((saul?1:-1)*(.02+.046*Math.sin(t*2)));
  // Sweep of the hair, including two loose locks on either side.
  p("M-134 -97 Q-106 -191 3 -169 Q133 -190 148 -64 L159 91 -166 99Z",hair,ink,6);
  sides(c,dir=>{
    c.save();c.translate(139,0);c.rotate((.025+.027*dir)*sway);
    p("M-91 -148 Q30 -170 42 -95 Q92 -73 54 -11 Q98 44 94 -9 Q138 45 64 86 L105 74 Q104 118 46 116 L59 148 Q-6 128 -52 65Z",hair,ink,6);
    p("M-2 -126 Q44 -114 24 -75 Q58 -63 31 -21 Q78 -73 43 -88 Q39 -129 -2 -126Z",edge,null);
    p("M22 -10 Q60 71 103 15 Q83 71 35 71 L67 92 Q0 80 22 -10Z","#120f1b",null);
    if(saul){
      for(let i=0;i<4;i++){
        c.save();c.translate(8+7*Math.sin(i*4),-100+50*i);
        p("M-18 -23 Q24 -49 44 -20 Q56 12 29 24 Q0 34 -3 5 Q14 28 28 3 Q34 -23 -7 -11Z",hair,ink,3);
        p("M-10 -24 Q35 -43 40 -7 Q25 -30 -10 -24Z","#655271",null);c.restore();
      }
    }
    c.restore();
    p("M117 -26 Q171 -58 159 13 Q153 51 114 54Z",skin,ink,5);
    p("M133 -5 Q161 -38 144 14 L129 34Z",shadow,null);
  });
  p("M-126 -72 Q-116 -139 -11 -155 Q110 -154 131 -68 L123 34 108 104 45 159 0 171 -67 144 -124 57Z",skin,ink,6);
  p("M-123 -80 Q-21 -117 100 -94 L65 -57 86 0 48 20 54 40 -8 90 -86 55 -91 22 -105 5Z",lit,null);
  p("M49 -103 L120 -75 124 -7 94 22 127 9 106 75 91 59 60 83 35 56 54 12 35 -27Z",shadow,null);
  p("M-105 -69 Q0 -115 124 -65 L99 -48 57 -59 6 -41 -71 -55Z","#9a3929",null);
  p("M-52 -63 Q-4 -44 43 -64 M-26 -70 Q-2 -61 22 -69",null,shadow,2);
  sides(c,dir=>{
    const blink=1-.98*Math.exp(-(((t-2.76)/.061)**2));
    // Deep eye sockets, sclerae clipped to the lids, low-set irises and brow ridges.
    p("M10 -26 L86 -56 109 -19 83 7 38 16 21 5Z","#752833",null);
    c.save();c.translate(0,-10+anger*2);c.scale(1,blink*(saul?.82:1.12));
    const lid="M20 0 Q48 -6 91 -20 Q83 10 61 10 Q39 13 20 0Z";
    p(lid,"#ffefd2",ink,4);
    c.save();c.clip(new Path2D(lid));
    const x=(saul?46:51)+(saul?-1:1)*dir*(6-anger*5);
    oval(c,x,-4,14,16,saul?"#762c29":"#935021",ink,2);
    oval(c,x,-6,9,12,black);
    oval(c,x-4,-3,3.8,3.4,"#fff");
    oval(c,x+5,5,2,1.5,"#ffab35");
    c.restore();c.restore();
    p("M27 0 Q60 19 82 -1 M90 -10 L103 -5 M91 -17 L108 -17",null,"#6e2926",2.5);
    p("M88 6 L117 -3 96 19 60 31Z",dir===-1?cream:skin,null);
    c.save();c.translate(5,-21+anger*6);c.rotate(-anger*.082);
    p("M3 -10 Q38 -30 85 -33 L100 -42 92 -21 106 -25 Q93 -10 69 -9 L2 10Z",black,ink,2);
    p("M22 -15 Q60 -28 82 -25 L55 -21Z","#664553",null);
    c.restore();
    p("M13 -14 L8 -36 18 -48 M50 54 L68 64 77 84",null,"#732328",3);
  });
  if(!saul){
    p("M-98 -37 L-78 -40 -80 -30 M-83 -24 L-79 -19 -75 -28","#bd7540",null);
    p("M-99 15 L-81 38 -84 29 -57 53",null,"#8e3729",3);
  }
  // Angular nose and cheek creases.
  p("M-10 -19 L-20 31 -32 44 -18 55 6 52 25 39 10 -8",skin,null);
  p("M9 -13 L31 38 13 55 -11 58 -30 48 2 43Z",shadow,null);
  p("M-10 -15 L-19 31 -29 42 M-35 41 Q-45 55 -23 51 M-19 53 L-4 58 21 48 Q36 51 31 39",null,ink,3.4);
  p("M-10 4 L-17 32 -7 39 0 30Z",cream,null);
  if(saul)p("M98 -53 L82 -22 M77 0 L67 29",null,"#702330",3);
  // Jaw movement carries the beard. The mouth opens independently of the cheeks.
  c.save();c.translate(0,10*mouth);if(saul)c.scale(1,.88);
  p("M-132 -34 L-103 17 -80 46 Q-32 76 0 60 Q49 72 101 26 L129 -24 127 54 147 92 119 91 Q127 123 88 157 L95 179 58 166 48 196 28 184 0 213 -32 188 -54 205 -68 172 -96 177 -92 152 -136 123 -124 110 -153 83 -130 83Z",hair,ink,6);
  sides(c,dir=>{
    p("M124 29 L116 69 129 80 105 68 112 95 67 138 72 116 45 144 75 96 84 100Z",dir===-1?"#5c4043":"#171221",null);
    p("M9 135 L2 185 24 155 16 188 51 157 18 205 -4 202Z","#16111c",null);
    p("M126 32 L130 73 140 85 M107 113 L92 143 M64 146 L55 167",null,dir===1?edge:"#b97448",2.7);
    if(saul){
      p("M25 137 Q40 168 74 142 Q35 188 25 137Z","#917881",null);
      p("M115 8 Q106 64 83 79 L105 67 93 90 Q118 71 115 8Z","#a699a9",null);
      p("M103 50 L111 25 M59 160 L47 173",null,"#ffe9ce",2);
    }
  });
  c.restore();
  c.save();c.translate(0,91);c.scale((saul?.83:1)-.12*mouth,.31+mouth*.90);
  const shape="M-58 15 Q-49 -15 -28 -17 L0 -14 26 -17 Q47 -17 58 15 Q38 45 0 44 Q-40 46 -58 15Z";
  p(shape,"#3c1021",ink,6);
  c.clip(new Path2D(shape));
  oval(c,2,45,44,22,"#bb3643",ink,3);
  p("M-59 -23 L58 -25 51 -4 38 4 1 0 -29 4 -50 -1Z","#ffe9c3",ink,3);
  p("M-57 22 Q0 48 56 22 L55 37 Q0 59 -54 37Z","#fff4d6",ink,3);
  c.restore();
  sides(c,()=>{
    p("M0 58 Q57 43 75 75 Q94 110 106 76 Q112 114 75 109 Q62 104 48 83 Q30 72 0 77",hair,ink,4);
    p("M4 65 Q45 48 66 73 Q43 63 32 67 L44 71Z","#66434a",null);
  });
  regalia(c,saul,sway);
  c.restore();
}

function air(c,saul,t,cx,cy){
  const warm=saul?"#ab95fb":"#ff9829",flare=saul?"#edc8ff":"#ffe284";
  const sky=c.createRadialGradient(cx,cy,58,cx,cy,800);
  [flare,warm,saul?"#35316b":"#98282b",saul?"#100d25":"#221021"].forEach((v,i)=>sky.addColorStop([0,.27,.60,1][i],v));
  c.fillStyle=sky;c.fillRect(0,0,1280,624);
  for(let i=0;i<82;i++){
    const a=i*2.4,d=156+((i*467-t*211)%503+503)%503;
    c.save();c.translate(cx,cy);c.rotate(a);
    c.globalAlpha=.09+.09*Math.abs(Math.sin(i*32+t));
    draw(c,"M"+d+" 0L1100 "+(6+i%4*9)+"L1100 -5Z",i%5?ink:cream,null);
    c.restore();
  }
  for(let i=0;i<64;i++){
    const x=((i*17.73+t*(60+i%9*30))%1240+cx-620+1280)%1280;
    const y=670-((i*141+t*(61+i%13*20))%740);
    c.save();c.translate(x,y);c.rotate(-1.1);c.globalAlpha=.35+.45*Math.cos(i+t)**2;
    oval(c,0,0,3+i%9,1+i%3,flare);
    c.restore();
  }
}
// The spectator shares one small, high-resolution portrait across the
// close-up and the playable scene. Only the reveal and gaze need to move.
function michalPortrait(closed){
  const layer=document.createElement("canvas");
  layer.width=layer.height=300;
  const c=layer.getContext("2d");
  c.translate(150,150);c.scale(1.35,1.35);c.lineJoin=c.lineCap="round";
  draw(c,"M-93 36Q-100 -28 -75 -68Q-39 -113 27 -97Q84 -86 88 -2L102 92Q72 78 41 83Q-28 106 -86 68Z",
    gradient(c,-80,-80,67,63,"#a675a8","#62396b","#351f4b"),"#29172e",5);
  draw(c,"M-94 31Q-103 -34 -65 -72Q-29 -101 2 -86Q-65 -84 -78 -8L-78 44Z","#dfacb2",null);
  draw(c,"M-71 14Q-75 -51 -17 -74Q44 -95 76 -32L60 47Q24 82 -49 67Z","#251828");
  draw(c,"M-74 -18Q-71 -53 -6 -62Q62 -61 58 6Q46 61 -15 80Q-68 67 -71 24Z",
       gradient(c,-42,-25,48,55,"#ffe4af","#f3b176","#cf7c52"));
  draw(c,"M-70 -16Q-70 -58 -8 -71Q56 -76 65 -6L51 19Q53 -15 1 -42Q-31 -18 -70 -16Z","#392335");
  draw(c,"M-69 -30Q-48 -67 -4 -63Q-35 -55 -43 -45Q-56 -32 -69 -30Z","#754655",null);
  draw(c,"M-76 -31Q-36 -61 1 -49L48 -30L53 -42Q-13 -94 -76 -42Z","#ffd577","#482b31",3);
  draw(c,"M-21 -63L-10 -49L-23 -31L-35 -47Z","#e0893c","#432338",3);
  draw(c,"M-23 -56L-17 -48L-24 -39L-29 -48Z","#da2453",null);
  c.save();c.translate(-17,0);
  sides(c,()=>{
    // Downturned brow, narrow eye, and a small, side-looking pupil.
    draw(c,"M8 7Q27 -2 48 -11Q46 25 8 7Z",closed?"#e4966c":"#fff6df",ink,3);
    if(!closed){
      oval(c,27,5,8.4,9.3,"#4a2731",ink,2);
      oval(c,25,6,4.3,6,ink);oval(c,29,2,2.8,2.7,"#fff7d9");
    }
    draw(c,"M7 6Q34 -9 55 -15L47 -5Q28 2 7 10Z",ink,ink,1.6);
    draw(c,"M5 -6Q28 -22 51 -22Q26 -23 8 2Z","#2b1b2a",ink,3);
    oval(c,37,27,13,5,"#e77c58a8");
  });c.restore();
  draw(c,"M-19 14L-24 26L-15 29",null,"#9b4f3a",2.7);
  draw(c,"M-39 50Q-21 31 11 50Q-20 43 -39 50Z","#7a2633","#612333",3);
  draw(c,"M51 -13Q68 -7 54 29L51 44Q75 23 67 -6Z","#372133");
  oval(c,50,42,7,11,"#ffd35b","#76342b",2);
  draw(c,"M38 -83L37 -74L30 -71M48 -80L48 -74L57 -72M56 -62L47 -62L46 -51M30 -62L37 -61L37 -54",
       null,"#ffceb4",4.5);
  return layer;
}
let spectator;
export function drawMichal(c,t,film=false){
  spectator??=[michalPortrait(false),michalPortrait(true)];
  const wall=film?1220:1250,height=film?624:540;
  const size=film?205:114;
  const peek=film?out((t-.58)/.76):1;
  const eye=(t+1.33)%3.97;
  c.save();
  c.beginPath();c.rect(0,0,wall,height);c.clip();
  c.translate(wall+size*(.46-.62*peek)+Math.sin(t*3.4)*2,film?193+7*Math.sin(t*3):161+2*Math.sin(t*2));
  c.rotate(-.16-.045*Math.sin(t*2.8));
  c.drawImage(spectator[eye<.115?1:0],-size/2,-size/2,size,size);
  c.restore();
  c.save();
  // Sunlit edge of the gate in front of her.
  c.translate(wall,0);
  const w=1280-wall,h=film?87:59;
  c.fillStyle=gradient(c,0,0,w,0,"#f8cf94","#d69a65","#996043");
  c.fillRect(0,0,w,height);
  c.fillStyle="#6e4142";c.fillRect(-2,0,3,height);
  c.fillStyle="#ffedbc";c.fillRect(2,0,3,height);
  for(let y=14;y<height;y+=h){
    c.fillStyle="#804639ac";c.fillRect(0,y,w,3);
    c.fillStyle="#f8daa0";c.fillRect(0,y+3,w,2);
  }
  c.restore();
}

function celebratingDavid(c,t,mouth){
  const joy=out((t-.42)/.23)*(1-out((t-1.03)/.35))+.86*out((t-4.15)/.38);
  const nod=4*Math.sin(7.5*t);
  const hair="#231c2a",rim="#754429",sky="#14213f";
  // Linen, the embroidered shoulder seam, and a moving blue mantle.
  draw(c,"M-288 331L-242 179Q-226 145 -85 110L86 113Q218 145 239 177L290 331Z",
    gradient(c,-210,189,179,267,"#eda952","#fffbe7","#fff3c4","#d39258"),sky,6);
  draw(c,"M-92 119Q-49 191 46 191L80 129L59 73L-62 75Z","#d8844d");
  draw(c,"M-124 111Q-109 185 7 198L159 136L178 149Q99 223 -2 219Q-140 184 -145 117Z","#ffdf84",rim,3);
  draw(c,"M33 351Q150 278 228 167L275 297L274 348Z","#daaa59",null);
  draw(c,"M-106 98Q47 185 228 155Q180 233 -93 283L-282 327L-269 217Q-246 150 -106 98Z",
    gradient(c,-180,143,75,298,"#7186bf","#364779","#172b50"),sky,6);
  draw(c,"M-231 184Q-51 204 116 171Q-26 238 -209 207Z","#8da6d3",null);
  draw(c,"M-263 258Q-74 241 152 185Q37 238 -263 272Z","#ffdf87",null);
  draw(c,"M-249 227Q-120 248 -45 210Q-140 235 -249 227Z","#1c2a53",null);
  oval(c,136,184,31,31,"#b36426",ink,4);oval(c,135,181,26,26,"#ffde74",rim);
  draw(c,"M135 163L150 181L135 199L120 181Z","#438285",sky,2);
  c.save();c.translate(0,nod-10*joy);c.rotate(-.055+.039*Math.sin(3*t)-.065*joy);
  // Tied golden band with long, free ends fluttering behind the curls.
  c.save();c.translate(139,-60);c.rotate(.18*Math.sin(t*6));
  draw(c,"M-9 -12Q44 -16 70 -45L93 -31L117 -29Q49 13 4 11Z","#ffda65","#442033",4);
  draw(c,"M-8 -4Q66 0 94 59L67 51L59 69Q34 13 0 11Z","#d58d39","#442033",4);
  c.restore();
  draw(c,"M-151 -66Q-194 -137 -102 -147Q-83 -211 -8 -172Q49 -225 93 -155Q163 -181 177 -99Q194 -63 167 -22Q212 34 153 55Q173 113 94 99Q30 167 -75 122Q-144 140 -140 85Q-204 70 -171 23Q-215 -10 -151 -66Z",hair,ink,6);
  sides(c,()=>{
    draw(c,"M99 -153Q147 -175 165 -125Q141 -154 117 -129Q154 -129 165 -90Q125 -130 71 -102Z","#6f4740",null);
    draw(c,"M149 -42Q182 -28 194 -58Q205 -9 160 -10Q177 12 195 7Q176 39 149 21Z",hair,ink,3);
    draw(c,"M119 32Q163 84 188 53Q186 101 125 91Q111 116 144 112Q98 145 84 91Z",hair,ink,4);
    draw(c,"M120 -16C171 -54 186 9 148 42L122 44Z","#ee9c65",ink,4);
    draw(c,"M137 22Q137 -12 157 -6Q143 12 150 16Z","#ae553c",null);
  });
  // Warm cheek shadows nest into the beard, which follows the jaw.
  c.save();c.translate(0,6*mouth);
  draw(c,"M-137 -12L-133 65Q-109 127 -60 137L-30 161L-17 153L6 175L28 155L47 163L78 134Q139 118 139 -18L57 -68Z",hair,ink,5);
  draw(c,"M70 109Q53 145 13 148L28 137Q3 145 -22 139L-7 149Q-73 136 -95 103Q-23 148 70 109Z","#513034",null);
  draw(c,"M-138 -63Q-114 -147 24 -126Q152 -121 137 -25Q138 9 109 52Q99 82 80 73Q63 85 41 103Q-4 121 -57 95Q-96 81 -110 49Q-137 36 -138 -63Z",
    gradient(c,-97,-73,88,114,"#ffda9b","#ffe8bb","#ffa662"),ink,4);
  draw(c,"M-130 -51Q-112 79 -29 96Q-109 85 -125 21L-137 -4Z","#dd834c",null);
  draw(c,"M-58 62Q-9 108 50 77Q23 105 -20 103Z","#e88b53",null);
  c.restore();
  // The smile widens on the cheer and follows the recorded syllables.
  const open=8+mouth*36+joy*9,w=47+joy*11;
  c.save();c.translate(-5,48);
  c.beginPath();c.moveTo(-w,-4);c.quadraticCurveTo(-2,10,w,-6);
  c.bezierCurveTo(.69*w,open*1.42,-.66*w,open*1.31,-w,-4);
  c.closePath();c.fillStyle="#511c2a";c.fill();c.lineWidth=4;c.strokeStyle="#491926";c.stroke();c.clip();
  draw(c,"M-56 -6L54 -10L39 9Q0 18 -39 8Z","#fffdf4","#b65545",1.4);
  if(open>16)oval(c,-3,open+2,37,open*.43,"#f66d6d","#a43847",2);
  c.restore();
  draw(c,"M-8 4L-20 25L-5 30L6 24",null,"#b65c3a",2.4);
  draw(c,"M-8 7L-17 22L-5 24Z","#fff5d0",null);
  const blink=Math.max(joy,1-Math.abs(t-2.22)*14);
  sides(c,side=>{
    oval(c,86,36,26,8,"#f3875d7d");
    for(let i=0;i<3;i++)draw(c,"M"+(74+i*7)+" 34l-3 6",null,"#cc6d53",1.7);
    draw(c,"M45 52Q54 41 63 46",null,"#a75837",2);
    c.save();c.translate(63,-4);
    if(blink>.74){
      draw(c,"M-32 6Q-1 -30 35 6Q-6 -11 -32 6Z",hair,ink,4);
    }else{
      c.scale(1,1-.65*blink);
      c.save();c.beginPath();c.moveTo(-33,0);c.quadraticCurveTo(-6,-39,36,-6);
      c.quadraticCurveTo(13,34,-33,0);c.closePath();c.fillStyle="#fff8e9";c.fill();c.clip();
      const u=-5+side*(4+Math.sin(t*2)*2);
      oval(c,u,-3,20,23,gradient(c,0,-17,0,18,"#28172a","#6a3526","#f2a33a"),ink,3);
      oval(c,u,-6,12,16,"#1c1423");
      oval(c,u-7*side,-10,6.1,6.1,"#fffef5");
      oval(c,u+side*9,4,3.4,3.4,"#fff1a5");
      c.restore();
      draw(c,"M-35 1Q-5 -39 39 -6Q4 -31 -35 1Z",hair,ink,3);
      draw(c,"M-28 9Q-8 22 20 12",null,"#863f33",2.3);
    }
    c.restore();
    c.save();c.translate(0,-joy*6);
    draw(c,"M26 -37Q48 -68 101 -40Q55 -54 30 -31Z",hair,ink,3);
    c.restore();
    draw(c,"M117 -78Q132 -34 106 -12Q132 -23 131 -51Q146 -25 128 14Q160 -3 151 -79Z",hair,ink,4);
  });
  // Dark wavy fringe, with a fabric band matching the dance sprite.
  draw(c,"M-155 -95Q0 -121 154 -100L163 -57Q3 -82 -156 -52Z",
    gradient(c,0,-107,0,-52,"#a35620","#ffdd80","#fff0ac","#c27522"),ink,5);
  draw(c,"M-151 -76Q-29 -103 148 -81",null,"#fff6b8",4);
  draw(c,"M-157 -109Q-189 -157 -126 -174Q-159 -141 -115 -135Q-128 -192 -54 -182Q-10 -176 22 -164Q61 -207 110 -160Q172 -163 158 -108Q132 -89 105 -121Q118 -98 141 -98Q87 -76 59 -120Q24 -122 8 -109Q12 -92 24 -82Q-35 -71 -41 -115Q-55 -82 -112 -93L-87 -118Q-120 -92 -157 -109Z",
    gradient(c,-64,-184,36,-84,"#704539","#32212a","#201b2a"),ink,5);
  draw(c,"M-98 -148Q-85 -190 -25 -162Q-62 -168 -63 -149Q-31 -161 -15 -126Q-46 -151 -98 -148Z","#976044",null);
  draw(c,"M30 -165Q64 -195 93 -144Q64 -167 51 -146Z","#9f6750",null);
  draw(c,"M-44 -141Q-26 -96 8 -100Q-22 -88 -44 -141Z","#936047",null);
  c.restore();
}

function festival(c,back,y,h,t){
  const z=1+.12*out(t/1.7);
  c.drawImage(back,0,y,back.width,h,-860*(z-1),-167*(z-1),1280*z,624*z);
  c.fillStyle=gradient(c,0,0,640,0,"#13223a","#143254f5","#132c50eb","#11244300");c.fillRect(0,0,640,624);
  c.fillStyle=gradient(c,0,624,0,200,"#1b1d3d7a","#44243700");c.fillRect(0,200,1280,424);
  const x=827-26*out(t/.93)+Math.cos(t*4.3)*4;
  const top=326-16*out(t/.74)+4*Math.sin(t*7);
  const a=1.7*t;
  c.save();c.translate(x,top);
  for(let i=0;i<17;i++){
    c.rotate(Math.PI*2/17);
    c.fillStyle=i%2?"#fffcc337":"#ffdb782d";
    c.beginPath();c.moveTo(0,7);c.lineTo(23,365);c.lineTo(97+Math.sin(a+i)*18,380);c.fill();
  }
  c.restore();
  drawMichal(c,t,true);
  // A springy push towards the smile, then a second, smaller accent.
  const zoom=.49+.71*out(t/.98)+.065*out((t-2.52)/.68)+.035*Math.sin(8.8*t);
  const idx=Math.floor(t*25),env=envelopes[2];
  const mouth=((+env[idx]||0)*.69+(+env[idx+1]||0)*.31)/9;
  c.save();c.translate(x,top+100*(1-out(t/.93)));c.scale(zoom,zoom);
  celebratingDavid(c,t,mouth);
  c.restore();
  for(let i=0;i<65;i++){
    const x=(i*107+Math.sin(i+3*t)*43+1280)%1280;
    const y=(i*67+t*(98+(i%7)*25))%628;
    if((x>558 && x<1180 && y>100 && y<489) || (x<557 && y>116 && y<456))continue;
    c.save();c.translate(x,y);c.rotate(i+t*5);
    c.fillStyle=["#ffcf4f","#ff7452","#ffffce","#7ee6da"][i%4];
    c.fillRect(-4,-2,10,6*Math.cos(i+t*4));c.restore();
  }
  for(const [x,y] of [[550,202],[1034,84],[552,450],[1080,336],[960,461]]){
    c.save();c.translate(x,y);
    const r=1.35+Math.cos(t*7+x)*.71;c.scale(r,r);
    draw(c,"M0 -13L3 -3L12 0L3 3L0 13L-3 3L-12 0L-3 -3Z","#ffffcf","#ef9829",1);
    c.restore();
  }
  title(c,2,t);
}

function title(c,stage,t){
  const who=scenes[stage],cut=who.cut??2.9,reveal=t<cut?.42:cut;
  const a=out((t-reveal)/.19),last=t>=cut;
  const color=stage===1?"#d5caff":"#ffd279";
  c.save();c.globalAlpha=a;
  c.translate((stage===1?704:84)+(stage===1?1:-1)*65*(1-a),0);
  c.fillStyle=color;c.fillRect(0,154,49,4);
  c.font="bold 24px 'Malgun Gothic',sans-serif";c.fillText(who.place,66,164);
  c.font="900 39px 'Malgun Gothic',sans-serif";c.fillStyle="#fff6db";c.fillText(who.name,0,225);
  const x=c.measureText(who.name).width;
  c.font="bold 17px 'Malgun Gothic',sans-serif";c.fillStyle="#efdfcf";c.fillText("·  AI 합성 음성",x+15,222);
  for(const [i,line] of (last?who.last:who.first).entries()){
    c.save();
    const b=out((t-reveal-.085*i)/.17);
    c.translate(3+(1-b)*-22,329+99*i);
    c.transform(1,0,-.076,1,0,0);
    c.globalAlpha*=b;c.font="900 "+(last?91:79)+"px 'Malgun Gothic',sans-serif";
    c.lineJoin="round";c.lineWidth=9;c.strokeStyle="#190f22";
    c.strokeText(line,0,5,491);c.fillStyle=i?color:"#fffbec";c.fillText(line,0,0,491);
    c.restore();
  }
  c.restore();
}
export function drawIntro(c,background,stage,seconds){
  const t=unit(seconds/5)*5,saul=stage===1;
  const W=background.width,H=background.height;
  const y=Math.round(H*stage/3)+1,h=Math.round(H*(stage+1)/3)-y-1;
  c.save();c.lineJoin="round";c.lineCap="round";
  c.fillStyle=ink;c.fillRect(0,0,1280,624);
  if(stage===2){
    festival(c,background,y,h,t);
  }else if(t<.39){
    const z=1.12+out(t/.39)*1.48;
    const left=saul?640:1042;
    c.drawImage(background,0,y,W,h,640-z*left+(!saul?Math.max(0,640-238*z):0),0,1280*z,624*z);
    const v=gradient(c,0,0,1280,0,"#100819aa","#190b1400","#100819bb");
    c.fillStyle=v;c.fillRect(0,0,1280,624);
  }else{
    const impact=out((t-2.82)/.32);
    const zoom=1.01+.23*out((t-.38)/1.05)+.11*t/5+.22*impact;
    const punch=Math.exp(-Math.abs(t-2.97)*12)+.6*Math.exp(-Math.abs(t-.45)*8);
    const cx=(saul?349:928)+(saul?-1:1)*25*impact+Math.sin(t*93)*8*punch;
    const cy=309-18*impact+Math.cos(t*79)*7*punch;
    air(c,saul,t,cx,cy);
    c.save();c.translate(cx,cy);c.scale(zoom*(saul?.94:1.06),zoom);
    cloak(c,saul,t);
    const k=t*25,i=Math.floor(k),values=envelopes[stage];
    const mouth=((+values[i]||0)*(1-k+i)+(+values[i+1]||0)*(k-i))/9;
    face(c,saul,t,mouth,.27+.2*Math.sin(t*3.4)+impact*.6);
    c.restore();
    c.fillStyle=gradient(c,saul?1280:0,0,saul?555:725,0,"#100a20ef","#170b1da6","#150b2000");
    c.fillRect(0,0,1280,624);
    title(c,stage,t);
  }
  // A single blade wipe at the cut, followed by an accent on the challenge.
  if(stage!==2)for(const at of [.39,2.9]){
    const pos=(t-at)/.32;
    if(Math.abs(pos)>.5)continue;
    c.save();c.translate(640+pos*2100,0);c.transform(1,0,-.4,1,0,0);
    c.fillStyle=gradient(c,-290,0,135,0,"#ffdd7500","#ffeab4bd","#fff8cd00");
    c.fillRect(-290,0,425,624);c.fillStyle="#fff5c8";c.fillRect(-74,0,10,624);
    c.restore();
  }
  c.fillStyle="#100d1a";c.fillRect(0,0,1280,22);c.fillRect(0,602,1280,22);
  c.fillStyle=saul?"#b2a2ed":"#ffca6a";c.fillRect(0,605,t*256,4);
  c.fillStyle="rgba(11,9,23,"+unit((t-4.77)/.23)+")";c.fillRect(0,0,1280,624);
  c.restore();
}
