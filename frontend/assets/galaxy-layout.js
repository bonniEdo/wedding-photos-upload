// Every edge must be traceable to a shared photo. Keep the full adjacency
// lists for exploration, and a sparse maximum spanning forest for the sky.
function constellation(people, connections, width, height) {
  const stars=people.map(person=>({person,neighbors:[],branch:[]}));
  const byId=new Map(stars.map(s=>[s.person.id,s]));
  const roots=new Map(stars.map(s=>[s,s]));
  function root(s) {
    while(roots.get(s)!==s) {
      roots.set(s,roots.get(roots.get(s)));
      s=roots.get(s);
    }
    return s;
  }
  const edges=[];
  for(const [from,to,count] of connections) {
    const a=byId.get(from), b=byId.get(to);
    if(!a||!b||a===b||count<1) continue;
    a.neighbors.push({star:b,count});
    b.neighbors.push({star:a,count});
    const left=root(a), right=root(b);
    if(left!==right) {
      roots.set(left,right);
      edges.push({a,b,count});
      a.branch.push(b);
      b.branch.push(a);
    }
  }

  // Place related guests consecutively on a winding grid. Leave space for
  // the central binary star, which is decorative and has no guest edges.
  const ordered=[],visited=new Set();
  for(const star of stars) {
    const stack=[star];
    while(stack.length) {
      const s=stack.pop();
      if(visited.has(s)) continue;
      visited.add(s);
      ordered.push(s);
      stack.push(...s.branch);
    }
  }
  const n=stars.length;
  let cols=Math.max(1,Math.round(Math.sqrt(n*width/height)));
  let rows=Math.max(1,Math.ceil(n/cols));
  let slots=[];
  while(slots.length<n) {
    slots=[];
    for(let row=0;row<rows;row++) {
      for(let col=0;col<cols;col++) {
        const x=((row%2?cols-1-col:col)+.5)/cols;
        const y=(row+.5)/rows;
        if(Math.abs(x-.5)*width<Math.min(100,width*.22) && Math.abs(y-.5)*height<Math.min(74,height*.2)) continue;
        slots.push({x,y});
      }
    }
    rows++;
  }
  ordered.forEach((star,i)=>{
    const {x,y}=slots[Math.floor((i+.5)*slots.length/n)];
    // Stable offsets keep the sky organic without moving on refresh.
    const offset=seed=>Math.sin(seed*78.233)*43758.5453%1;
    star.x=width*x+offset(i+1)*Math.min(width/cols*.26,54);
    star.y=height*y+offset(i+201)*Math.min(height/(rows-1)*.26,44);
  });
  return {stars,edges,byId};
}
