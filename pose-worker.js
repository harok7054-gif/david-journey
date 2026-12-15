/* YOLOv8 COCO pose, single-class raw output [1,56,8400]. */
importScripts("vendor/ort.wasm.min.js");
ort.env.wasm.numThreads=self.crossOriginIsolated ? Math.min(4,self.navigator.hardwareConcurrency||1) : 1;
ort.env.wasm.wasmPaths=new URL("./vendor/",self.location.href).href;
let session,inputName,outputName,input;
const size=640;
function overlap(a,b){
  const x=Math.max(0,Math.min(a.x+a.w/2,b.x+b.w/2)-Math.max(a.x-a.w/2,b.x-b.w/2));
  const y=Math.max(0,Math.min(a.y+a.h/2,b.y+b.h/2)-Math.max(a.y-a.h/2,b.y-b.h/2));
  return x*y/(a.w*a.h+b.w*b.h-x*y||1);
}
function decode(t){
  const [,n,count]=t.dims;
  if(n!==56 || !count)throw Error("예상과 다른 포즈 모델 출력 "+t.dims.join("×"));
  const b=t.data,list=[];
  for(let i=0;i<count;i++){
    const confidence=b[4*count+i];if(confidence<.32)continue;
    const item={x:b[i],y:b[count+i],w:b[2*count+i],h:b[3*count+i],confidence,index:i};
    list.push(item);
  }
  const chosen=[];
  for(const obj of list.sort((a,b)=>b.confidence-a.confidence)){
    if(chosen.some(c=>overlap(c,obj)>.45))continue;
    obj.joints=Array.from({length:17},(_,k)=>{
      const pos=(5+k*3)*count+obj.index;
      return [b[pos],b[pos+count],b[pos+2*count]];
    });
    chosen.push(obj);if(chosen.length===8)break;
  }
  return chosen;
}
self.onmessage=async({data})=>{
  try{
    if(data.type==="load"){
      session=await ort.InferenceSession.create("vendor/yolov8n-pose.onnx",{executionProviders:["wasm"],graphOptimizationLevel:"all"});
      inputName=session.inputNames[0];outputName=session.outputNames[0];
      input=new ort.Tensor("float32",new Float32Array(3*size*size),[1,3,size,size]);
      self.postMessage({type:"ready"});return;
    }
    const rgba=new Uint8ClampedArray(data.pixels),rgb=input.data,area=size*size;
    for(let i=0,p=0;i<area;i++,p+=4){rgb[i]=rgba[p]/255;rgb[i+area]=rgba[p+1]/255;rgb[i+2*area]=rgba[p+2]/255;}
    const start=performance.now(),outputs=await session.run({[inputName]:input}),out=outputs[outputName];
    const people=decode(out);out.dispose();
    self.postMessage({type:"frame",people,ms:performance.now()-start,frameId:data.frameId});
  }catch(e){self.postMessage({type:"error",message:String(e?.message||e)});}
};

