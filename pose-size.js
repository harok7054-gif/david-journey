// Loaded in the pose worker only. Keep the original YOLOv8n weights and offline
// sidecar intact. This export has a static head, so resizing images alone would
// still run 640x640 convolutions. Rebuild its grids once per camera connection.
function inputSize(aspect){
  if(!(aspect>0) || !Number.isFinite(aspect))aspect=16/9;
  const ratio=Math.max(aspect,1/aspect);
  // Keep enough detail to see distant hands when scanning the entire booth.
  const wide=Math.min(416,Math.ceil(256*ratio/32)*32);
  const short=Math.max(128,Math.min(256,Math.ceil(wide/ratio/32)*32));
  return aspect>=1?[wide,short]:[short,wide];
}

function resizePoseModel(bytes,width,height){
  if(![width,height].every(n=>Number.isInteger(n) && n>=128 && n<=640 && n%32===0))
    throw Error("Unsupported pose dimensions");
  // A minimal length-delimited protobuf traversal. Unchanged fields, including
  // all convolution parameters, are copied verbatim. Fail closed on other exports.
  const join=parts=>{
    const out=new Uint8Array(parts.reduce((n,a)=>n+a.length,0));
    let at=0;
    for(const p of parts){out.set(p,at);at+=p.length;}
    return out;
  };
  const number=n=>{
    const a=[];
    while(n>=128){a.push((n&127)|128);n>>>=7;}
    return Uint8Array.from([...a,n]);
  };
  function edit(message,change){
    let pos=0;
    function read(){
      let n=0;
      for(let shift=0;shift<32 && pos<message.length;shift+=7){
        const byte=message[pos++];
        n|=(byte&127)<<shift;
        if(!(byte&128))return n;
      }
      throw Error("Unexpected ONNX varint");
    }
    const parts=[];
    while(pos<message.length){
      const start=pos,key=read(),kind=key&7;
      if(kind!==0 && kind!==2)throw Error("Unexpected ONNX field");
      const size=read();
      const value=kind===2?message.subarray(pos,pos+size):size;
      if(kind===2)pos+=size;
      if(pos>message.length || size<0)throw Error("Truncated ONNX field");
      const next=change(key>>>3,value);
      if(next===undefined)parts.push(message.subarray(start,pos));
      else if(kind===0)parts.push(number(key),number(next));
      else parts.push(number(key),number(next.length),next);
    }
    return join(parts);
  }
  const encoder=new TextEncoder(),decoder=new TextDecoder();
  const count=width*height/1024*21;
  const centers=new Float32Array(2*count),corners=new Float32Array(2*count);
  const strides=new Float32Array(count);
  let i=0;
  for(const s of [8,16,32]){
    for(let y=0;y<height/s;y++)for(let x=0;x<width/s;x++,i++){
      centers[i]=x+.5;centers[i+count]=y+.5;
      corners[i]=x;corners[i+count]=y;
      strides[i]=s;
    }
  }
  const grids=new Map([
    ["Constant_13",centers],["Constant_14",centers],["Constant_16",strides],
    ["Constant_23",corners],["Constant_24",strides]
  ]);
  const shapes=new Set(["dfl/Constant","dfl/Constant_1"]);
  let replaced=0;
  function node(data){
    let name;
    return edit(data,(field,value)=>{
      if(field===3)name=decoder.decode(value).replace(/^\/model\.22\//,"");
      if(field!==5 || !(grids.has(name) || shapes.has(name)))return;
      return edit(value,(attr,tensor)=>attr===5?edit(tensor,(key,v)=>{
        if(key===1 && v===8400)return count;
        if(key!==9)return;
        replaced++;
        if(grids.has(name)){
          const grid=grids.get(name);
          if(v.length!==grid.length/count*8400*4)throw Error("Unexpected anchor grid");
          return new Uint8Array(grid.buffer);
        }
        const shape=v.slice(),view=new DataView(shape.buffer);
        if(view.getBigInt64(shape.length-8,true)!==8400n)throw Error("Unexpected DFL shape");
        view.setBigInt64(shape.length-8,BigInt(count),true);
        return shape;
      }):undefined);
    });
  }
  function dimensions(info,expected,next){
    let index=0;
    function descend(data,level){
      return edit(data,(k,v)=>{
        if(k!==[2,1,2,1,1][level])return;
        if(level<4)return descend(v,level+1);
        if(v!==expected[index])throw Error("Unexpected model shape");
        return next[index++];
      });
    }
    const result=descend(info,0);
    if(index!==expected.length)throw Error("Unexpected model rank");
    replaced++;
    return result;
  }
  const result=edit(bytes,(field,value)=>{
    if(field===7)return edit(value,(k,v)=>{
      if(k===1)return node(v);
      if(k===11)return dimensions(v,[1,3,640,640],[1,3,height,width]);
      if(k===12)return dimensions(v,[1,56,8400],[1,56,count]);
    });
    if(field===14){
      let imageSize=false;
      return edit(value,(k,v)=>{
        if(k===1)imageSize=decoder.decode(v)==="imgsz";
        if(k===2 && imageSize)return encoder.encode("["+height+", "+width+"]");
      });
    }
  });
  if(replaced!==9)throw Error("Unknown pose model");
  return result;
}
