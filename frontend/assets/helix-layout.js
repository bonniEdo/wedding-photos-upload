// Rungs are visual groupings. Only the API's shared photos create relationships.
function guestGraph(people,connections){
  const guests=people.map(person=>({person,neighbors:[]}));
  const byId=new Map(guests.map(g=>[g.person.id,g]));
  for(const [from,to,count] of connections){
    const a=byId.get(from),b=byId.get(to);
    if(!a||!b||a===b||count<1)continue;
    a.neighbors.push({guest:b,count});
    b.neighbors.push({guest:a,count});
  }
  return {guests,byId};
}

const tilt=57*Math.PI/180, cosTilt=Math.cos(tilt), sinTilt=Math.sin(tilt);
const twist=Math.PI/4; // Eight pairs per revolution.
function helixLayout(width,height,zoom){
  const pitch=Math.max(340,Math.min(880,width*1.04,height*.76))*zoom;
  const radius=Math.min(pitch*.215,width*.23);
  const spacing=pitch/8;
  const diameter=Math.min(spacing*.78,76);
  // Include endpoints just outside the viewport so the curves run off the edges.
  const reach=Math.min((width/2+radius*sinTilt+diameter)/cosTilt,
                       (height/2+radius*cosTilt+diameter)/sinTilt);
  return {width,height,radius,spacing,diameter,extent:Math.ceil(reach/spacing)+1};
}

// Both the drawing and the hit targets use this same projection. The small
// axial depth offset keeps a pair from coinciding when viewed edge-on.
function endpoint(layout,row,phase,side){
  const angle=row*twist+phase;
  const z=side*Math.sin(angle);
  const along=(row+.23*z)*layout.spacing;
  const across=side*Math.cos(angle)*layout.radius;
  return {
    x:layout.width/2+cosTilt*along+sinTilt*across,
    y:layout.height/2-sinTilt*along+cosTilt*across,
    z
  };
}

function portraitDiameter({width,height,diameter},{x,y,z}){
  // Keep the original depth effect in the center. Smoothly taper toward
  // the nearest edge, using each axis's own scale on narrow screens.
  const distance=Math.max(Math.abs(2*x/width-1),Math.abs(2*y/height-1));
  const t=Math.max(0,Math.min(1,(distance-.4)/.6));
  return diameter*(1+.26*z)*(1-.48*t*t*(3-2*t));
}

function visibleRows({extent},count,travel){
  if(!count)return [];
  // Wrap individual endpoints, so in an odd album the last guest pairs
  // with the first. A whole number of albums keeps recycled slots stable.
  const capacity=Math.ceil((4*extent+2)/count)*count;
  const center=Math.floor(count/4)-travel;
  const rows=[];
  for(let i=Math.ceil(center-extent);i<=center+extent;i++){
    const first=((2*i)%capacity+capacity)%capacity;
    rows.push({row:i-center,first,second:(first+1)%capacity});
  }
  return rows;
}
