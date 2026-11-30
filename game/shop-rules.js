// Each row contains the cost to reach this level and the odds for stars 1–5.
const LEVELS=[
  [10, [100,0,0,0,0]],
  [20, [100,0,0,0,0]],
  [40, [75,25,0,0,0]],
  [80, [55,30,15,0,0]],
  [120,[45,33,20,2,0]],
  [160,[30,40,25,5,0]],
  [240,[16,30,43,10,1]],
  [280,[15,20,35,25,5]],
  [320,[10,15,25,35,15]],
  [400,[5,10,20,40,25]],
].map(([cost,odds])=>Object.freeze({cost,odds:Object.freeze(odds)}));

export const SHOP_MAX_LEVEL=LEVELS.length;
export const shopOdds=level=>(LEVELS[level-1]??LEVELS[0]).odds;
export const nextLevelCost=level=>LEVELS[level]?.cost;

export function rollShopStar(level,roll){
  const odds=shopOdds(level);
  let threshold=0;
  for(let i=0;i<odds.length-1;i++){
    threshold+=odds[i];
    if(roll<threshold/100)return i+1;
  }
  return odds.length;
}
