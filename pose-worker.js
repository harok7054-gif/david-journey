/* YOLOv8 COCO pose, single-class raw output [1,56,anchors]. */
importScripts("pose-size.js");
importScripts("vendor/ort.wasm.min.js");
ort.env.wasm.numThreads=self.crossOriginIsolated ? Math.min(4,self.navigator.hardwareConcurrency||1) : 1;
ort.env.wasm.wasmPaths=new URL("./vendor/",self.location.href).href;
let overview,focus,court;
async function prepare(bytes,width,height){
  const session=await ort.InferenceSession.create(bytes,{executionProviders:["wasm"],graphOptimizationLevel:"all"});
  const input=new ort.Tensor("float32",new Float32Array(3*width*height),[1,3,height,width]);
  let context;
  try{context=new OffscreenCanvas(width,height).getContext("2d",{willReadFrequently:true});}
  catch{context=null;}
  return {session,input,width,height,context};
}
async function openModel(bytes,aspect){
  const [width,height]=inputSize(aspect);
  try{
    overview=await prepare(resizePoseModel(bytes,width,height),width,height);
  }catch{
    overview=await prepare(bytes,640,640);
    return;
  }
  // Each frame uses one session. Both specialised models are optional.
  try{focus=await prepare(resizePoseModel(bytes,128,160,true),128,160);}
  catch{focus=null;}
  const cw=aspect>=1?256:160,ch=aspect>=1?160:256;
  try{court=await prepare(resizePoseModel(bytes,cw,ch,false,true),cw,ch);}
  catch{court=null;}
}
function readPixels(data,{width,height,context}){
  if(!data.bitmap)return new Uint8ClampedArray(data.pixels);
  const {px,py,w,h}=data.box;
  try{
    context.fillStyle="#727272";
    context.fillRect(0,0,width,height);
    context.drawImage(data.bitmap,px,py,w,h);
    return context.getImageData(0,0,width,height).data;
  }finally{data.bitmap.close();}
}

// Five small torso patches, represented by mean RGB. No face pixels or frames retained.
function shirtColors(j,rgba,width,height){
  if([5,6,11,12].some(i=>j[i][2]<.5))return null;
  const colors=[];
  const radius=Math.max(1,Math.min(7,Math.round(Math.abs(j[5][0]-j[6][0])*.065)));
  for(const [u,v] of [[.28,.28],[.72,.28],[.3,.66],[.7,.66],[.5,.84]]){
    const xy=[0,1].map(k=>Math.round((j[5][k]*(1-u)+j[6][k]*u)*(1-v)+(j[11][k]*(1-u)+j[12][k]*u)*v));
    const sums=[0,0,0];
    let count=0;
    for(let y=xy[1]-radius;y<=xy[1]+radius;y++){
      for(let x=xy[0]-radius;x<=xy[0]+radius;x++){
        if(x<0 || y<0 || x>=width || y>=height)continue;
        const index=(y*width+x)*4;
        for(let k=0;k<3;k++)sums[k]+=rgba[index+k];
        count++;
      }
    }
    if(!count)return null;
    colors.push(...sums.map(sum=>sum/(count*255)));
  }
  return colors;
}
function overlap(a,b){
  const x=Math.max(0,Math.min(a.x+a.w/2,b.x+b.w/2)-Math.max(a.x-a.w/2,b.x-b.w/2));
  const y=Math.max(0,Math.min(a.y+a.h/2,b.y+b.h/2)-Math.max(a.y-a.h/2,b.y-b.h/2));
  return x*y/(a.w*a.h+b.w*b.h-x*y||1);
}
// Sample the same shirt area even when a profile hides an arm. Relative
// offsets come from the last accepted pose, never from a new volunteer.
function boxColors(obj,region,rgba,width,height){
  if(!region)return null;
  const j=[];
  for(const [n,dy] of [[5,region.neck],[11,region.waist]]){
    const span=Math.min(.33*obj.w,region.half*obj.h);
    j[n]=[obj.x+span,obj.y+dy*obj.h,1];j[n+1]=[obj.x-span,obj.y+dy*obj.h,1];
  }
  return shirtColors(j,rgba,width,height);
}
function decode(t,rgba,width,height,seated=false,boxes=false,region=null){
  const [,n,count]=t.dims;
  if(n!==(boxes?5:56) || !count)throw Error("예상과 다른 포즈 모델 출력 "+t.dims.join("×"));
  const b=t.data,list=[];
  for(let i=0;i<count;i++){
    const confidence=b[4*count+i];if(confidence<.28)continue;
    const item={x:b[i],y:b[count+i],w:b[2*count+i],h:b[3*count+i],confidence,index:i};
    list.push(item);
  }
  const chosen=[];
  for(const obj of list.sort((a,b)=>b.confidence-a.confidence)){
    if(chosen.some(c=>overlap(c,obj)>.53))continue;
    // The shared model has a 17-point head. Never read or transfer knee and
    // ankle predictions for the upper-body game.
    obj.joints=Array.from({length:boxes?0:seated?13:17},(_,k)=>{
      const pos=(5+k*3)*count+obj.index;
      return [b[pos],b[pos+count],b[pos+2*count]];
    });
    obj.colors=(!boxes && shirtColors(obj.joints,rgba,width,height)) || boxColors(obj,region,rgba,width,height);
    chosen.push(obj);
    if(chosen.length===16)break;
  }
  return chosen;
}
self.onmessage=async({data})=>{
  try{
    if(data.type==="load"){
      const response=await fetch("vendor/yolov8n-pose.onnx");
      if(!response.ok)throw Error("YOLO 모델을 열 수 없습니다.");
      await openModel(new Uint8Array(await response.arrayBuffer()),data.aspect);
      const {width,height,context}=overview;
      self.postMessage({type:"ready",bitmap:!!context && (!focus || !!focus.context) && (!court || !!court.context),
        courtWidth:court?.width||0,courtHeight:court?.height||0,
        width,height,focusWidth:focus?.width||0,focusHeight:focus?.height||0});
      return;
    }
    const model=data.boxes?court:data.focused?focus:overview;
    const {session,input,width,height}=model;
    let rgba;
    try{rgba=readPixels(data,model);}
    catch{self.postMessage({type:"fallback"});return;}
    const rgb=input.data,area=width*height;
    for(let i=0,p=0;i<area;i++,p+=4){rgb[i]=rgba[p]/255;rgb[i+area]=rgba[p+1]/255;rgb[i+2*area]=rgba[p+2]/255;}
    const start=performance.now();
    const outputs=await session.run({[session.inputNames[0]]:input}),out=outputs[session.outputNames[0]];
    try{
      const people=decode(out,rgba,width,height,data.seated,data.boxes,data.region);
      self.postMessage({type:"frame",people,ms:performance.now()-start,frameId:data.frameId});
    }finally{out.dispose();}
  }catch(e){
    if(data.boxes){
      const failed=court;court=null;
      self.postMessage({type:"courtFallback",frameId:data.frameId});
      await failed?.session.release().catch(()=>{});
    }else if(data.focused){
      const failed=focus;
      focus=null;
      self.postMessage({type:"overview",frameId:data.frameId});
      await failed?.session.release().catch(()=>{});
    }else self.postMessage({type:"error",message:String(e?.message||e)});
  }
};

