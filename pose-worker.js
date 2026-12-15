/* YOLOv8 COCO pose, single-class raw output [1,56,8400]. */
importScripts("vendor/ort.wasm.min.js");
ort.env.wasm.numThreads=self.crossOriginIsolated ? Math.min(4,self.navigator.hardwareConcurrency||1) : 1;
ort.env.wasm.wasmPaths=new URL("./vendor/",self.location.href).href;
let session,inputName,outputName,input;
const size=640;
let context;
function readPixels(data){
  if(!data.bitmap)return new Uint8ClampedArray(data.pixels);
  const {px,py,w,h}=data.box;
  try{
    context.fillStyle="#727272";
    context.fillRect(0,0,size,size);
    context.drawImage(data.bitmap,px,py,w,h);
    return context.getImageData(0,0,size,size).data;
  }finally{data.bitmap.close();}
}

// Five small torso patches, represented by mean RGB. No face pixels or frames retained.
function shirtColors(j,rgba){
  if([5,6,11,12].some(i=>j[i][2]<.5))return null;
  const colors=[];
  const radius=Math.max(1,Math.min(7,Math.round(Math.abs(j[5][0]-j[6][0])*.065)));
  for(const [u,v] of [[.28,.28],[.72,.28],[.3,.66],[.7,.66],[.5,.84]]){
    const xy=[0,1].map(k=>Math.round((j[5][k]*(1-u)+j[6][k]*u)*(1-v)+(j[11][k]*(1-u)+j[12][k]*u)*v));
    const sums=[0,0,0];
    let count=0;
    for(let y=xy[1]-radius;y<=xy[1]+radius;y++){
      for(let x=xy[0]-radius;x<=xy[0]+radius;x++){
        if(x<0 || y<0 || x>=size || y>=size)continue;
        const index=(y*size+x)*4;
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
function decode(t,rgba){
  const [,n,count]=t.dims;
  if(n!==56 || !count)throw Error("예상과 다른 포즈 모델 출력 "+t.dims.join("×"));
  const b=t.data,list=[];
  for(let i=0;i<count;i++){
    const confidence=b[4*count+i];if(confidence<.28)continue;
    const item={x:b[i],y:b[count+i],w:b[2*count+i],h:b[3*count+i],confidence,index:i};
    list.push(item);
  }
  const chosen=[];
  for(const obj of list.sort((a,b)=>b.confidence-a.confidence)){
    if(chosen.some(c=>overlap(c,obj)>.53))continue;
    obj.joints=Array.from({length:17},(_,k)=>{
      const pos=(5+k*3)*count+obj.index;
      return [b[pos],b[pos+count],b[pos+2*count]];
    });
    obj.colors=shirtColors(obj.joints,rgba);
    chosen.push(obj);
    if(chosen.length===16)break;
  }
  return chosen;
}
self.onmessage=async({data})=>{
  try{
    if(data.type==="load"){
      session=await ort.InferenceSession.create("vendor/yolov8n-pose.onnx",{executionProviders:["wasm"],graphOptimizationLevel:"all"});
      inputName=session.inputNames[0];outputName=session.outputNames[0];
      input=new ort.Tensor("float32",new Float32Array(3*size*size),[1,3,size,size]);
      try{context=new OffscreenCanvas(size,size).getContext("2d",{willReadFrequently:true});}
      catch{context=null;}
      self.postMessage({type:"ready",bitmap:!!context});return;
    }
    let rgba;
    try{rgba=readPixels(data);}
    catch{self.postMessage({type:"fallback"});return;}
    const rgb=input.data,area=size*size;
    for(let i=0,p=0;i<area;i++,p+=4){rgb[i]=rgba[p]/255;rgb[i+area]=rgba[p+1]/255;rgb[i+2*area]=rgba[p+2]/255;}
    const start=performance.now(),outputs=await session.run({[inputName]:input}),out=outputs[outputName];
    const people=decode(out,rgba);out.dispose();
    self.postMessage({type:"frame",people,ms:performance.now()-start,frameId:data.frameId});
  }catch(e){self.postMessage({type:"error",message:String(e?.message||e)});}
};

