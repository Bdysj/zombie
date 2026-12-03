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

// Auto-Chess 1v1 Shop Table (Levels 1–10):
// Separate control of shop level, population cap (4 -> 5 -> 6), and star odds (Lv 7 unlocks 4★ rolls!)
const AUTOCHESS_LEVELS=[
  [0,  4, [100,0,0,0,0]],   // Lv 1
  [4,  4, [80,20,0,0,0]],   // Lv 2
  [6,  4, [65,30,5,0,0]],   // Lv 3
  [10, 5, [50,35,15,0,0]],  // Lv 4 (Pop -> 5)
  [12, 5, [35,40,25,0,0]],  // Lv 5
  [14, 5, [25,38,37,0,0]],  // Lv 6
  [18, 6, [15,30,42,13,0]], // Lv 7 (Pop -> 6, unlocks 4★ rolls!)
  [22, 6, [10,22,40,25,3]], // Lv 8 (unlocks rare 5★ rolls)
  [26, 6, [5,15,34,36,10]], // Lv 9
  [30, 6, [2,8,25,43,22]],  // Lv 10
].map(([cost,popCap,odds])=>Object.freeze({cost,popCap,odds:Object.freeze(odds)}));

export const AUTOCHESS_MAX_LEVEL=AUTOCHESS_LEVELS.length;
export const autochessShopOdds=level=>(AUTOCHESS_LEVELS[Math.max(1,Math.min(AUTOCHESS_MAX_LEVEL,level||1))-1]).odds;
export const autochessPopCap=level=>(AUTOCHESS_LEVELS[Math.max(1,Math.min(AUTOCHESS_MAX_LEVEL,level||1))-1]).popCap;
export const autochessNextLevelCost=level=>AUTOCHESS_LEVELS[Math.max(1,level||1)]?.cost;

export function rollAutochessStar(level,roll){
  const odds=autochessShopOdds(level);
  let threshold=0;
  for(let i=0;i<odds.length-1;i++){
    threshold+=odds[i];
    if(roll<threshold/100)return i+1;
  }
  return odds.length;
}
