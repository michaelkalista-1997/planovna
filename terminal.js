function drawTerminal(canvas) {
  const ctx=canvas.getContext("2d");
  if (!ctx) return;
  canvas.width=252;
  canvas.height=195;
  const palette={edge:"#8fc495",top:"#8ba68c",front:"#546e59",side:"#344f3d",vent:"#182e22",screen:"#091b12",phosphor:"#bbff8b"};
  const project=([across,depth,height])=>[
    Math.round(54+across+depth*.64),Math.round(148+across*.16-depth*.43-height)
  ];
  function face(points,fill,outline){
    ctx.beginPath();
    points.forEach((point,index)=>{const [left,top]=project(point);if(index)ctx.lineTo(left,top);else ctx.moveTo(left,top);});
    ctx.closePath();ctx.fillStyle=fill;ctx.fill();
    if(outline){ctx.strokeStyle=outline;ctx.lineWidth=.85;ctx.stroke();}
  }
  function box(left,front,bottom,width,depth,height,colors){
    const right=left+width,back=front+depth,top=bottom+height;
    face([[left,front,top],[right,front,top],[right,back,top],[left,back,top]],colors.top,palette.edge);
    face([[right,front,bottom],[right,back,bottom],[right,back,top],[right,front,top]],colors.side);
    face([[left,front,bottom],[right,front,bottom],[right,front,top],[left,front,top]],colors.front);
  }
  function panel(left,bottom,width,height,color,depth=0){
    face([[left,depth,bottom],[left+width,depth,bottom],[left+width,depth,bottom+height],[left,depth,bottom+height]],color);
  }
  box(-4,-6,0,124,62,18,palette);
  panel(7,7,51,3,palette.vent,-6);
  panel(81,8,24,3,palette.vent,-6);
  panel(111,8,3,3,palette.phosphor,-6);
  box(28,9,18,52,29,6,palette);
  box(1,0,24,111,52,92,palette);
  panel(6,29,99,81,"#98b299");
  panel(9,39,92,68,"#385442");
  face([[13,0,47],[16,0,102],[93,0,101],[98,0,97],[98,0,48],[94,0,44],[17,0,44]],palette.screen);
  for(let height=47;height<101;height+=3) panel(18,height,75,.6,"#183223");
  face([[27,0,87],[37,0,82],[27,0,76],[27,0,79],[32,0,82],[27,0,84]],palette.phosphor);
  panel(40,76,11,2,palette.phosphor);
  for(const [index,width] of [41,25,48].entries()) panel(26,69-index*6,width,1.3,"#50895c");
  panel(13,33,12,2,palette.side);
  panel(93,32,4,3,palette.phosphor);
  for(let depth=8;depth<47;depth+=4) {
    face([[112,depth,47],[112,depth+1.5,47],[112,depth+1.5,96],[112,depth,96]],palette.vent);
  }
  box(-13,-49,0,113,34,5,palette);
  const keyColors={top:"#77987c",front:"#294331",side:palette.side};
  for(let row=0;row<3;row++){
    for(let col=0;col<13;col++) box(-9+col*8,-37+row*7,5,6,5,2,keyColors);
  }
  box(14,-46,5,44,5,2,keyColors);
}
