import {PLANTS} from './config.js';
import {ZOMBIES} from './duel.js';
export function availableCatalogs(team){return team==='plants'||team==='zombies'?[team]:['plants','zombies'];}
export function selectedCatalog(requested,team){const allowed=availableCatalogs(team);return allowed.includes(requested)?requested:allowed[0];}
export function catalogCards(catalog){return Object.keys(catalog==='zombies'?ZOMBIES:PLANTS);}
