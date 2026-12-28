type Point=readonly [number,number,number]
export function distance(a:Point,b:Point){
  if(a.length!==3||b.length!==3||![...a,...b].every(Number.isFinite)) throw Error('POSITION')
  return Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])
}
