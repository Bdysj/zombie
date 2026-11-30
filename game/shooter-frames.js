const eyes={
  pea:{color:'#29450f',positions:[[118.4,35.8,4.7,6.2],[126.0,31.6,3.3,4.1]]},
  frost:{color:'#124356',positions:[[123.4,40.8,4.9,6.0],[131.4,37.3,3.3,4.2]]},
  'classic-repeater':{color:'#2b4a13',positions:[[123.8,42.4,5.1,7.0],[131.1,38,3.7,4.6]]},
};
const byImage=new WeakMap();

function closeEyes(ctx,style){
  for(const [cx,cy,rx,ry] of style.positions){
    const x=Math.floor(cx-rx),y=Math.floor(cy-ry),w=Math.ceil(rx*2)+2,h=Math.ceil(ry*2)+2;
    const pixels=ctx.getImageData(x,y,w,h);
    const skin=ctx.getImageData(x-10,y,1,h).data;
    for(let row=0;row<h;row++)for(let col=0;col<w;col++){
      const radius=Math.hypot((x+col-cx)/rx,(y+row-cy)/ry);
      if(radius>=1)continue;
      const blend=Math.min(1,(1-radius)*5),i=(row*w+col)*4;
      for(let c=0;c<3;c++)pixels.data[i+c]=pixels.data[i+c]*(1-blend)+skin[row*4+c]*blend;
    }
    ctx.putImageData(pixels,x,y);
    ctx.strokeStyle=style.color;ctx.lineWidth=rx>4.4?1.8:1.25;ctx.lineCap='round';
    ctx.beginPath();ctx.moveTo(cx-rx*.62,cy+.4);ctx.quadraticCurveTo(cx,cy+2.0,cx+rx*.62,cy-.7);ctx.stroke();
  }
}

function isolateBloom(ctx,width,height){
  const frame=ctx.getImageData(0,0,width,height);
  const rgba=frame.data,seen=new Uint8Array(width*height),stack=[Math.floor(height*.64)*width+Math.floor(width*.48)];
  while(stack.length){
    const i=stack.pop();
    if(seen[i]||rgba[i*4+3]<37)continue;
    seen[i]=1;
    if(i%width)stack.push(i-1);
    if(i%width<width-1)stack.push(i+1);
    if(i>=width)stack.push(i-width);
    if(i+width<seen.length)stack.push(i+width);
  }
  if(!seen.some(Boolean))return;
  for(let i=0;i<seen.length;i++)if(!seen[i])rgba[i*4+3]=0;
  ctx.putImageData(frame,0,0);
}

export function shooterFrame(image,rect,kind){
  let frames=byImage.get(image);
  if(!frames)byImage.set(image,frames=new Map());
  const {x,y,width,height}=rect;
  const key=[x,y,width,height,kind].join(':');
  if(frames.has(key))return frames.get(key);
  const canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(image,x,y,width,height,0,0,width,height);
  if(kind==='bloom')isolateBloom(ctx,width,height);
  else if(eyes[kind])closeEyes(ctx,eyes[kind]);
  frames.set(key,canvas);
  return canvas;
}
