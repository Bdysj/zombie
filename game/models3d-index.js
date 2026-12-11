// Barrel for the 3D character roster: importing this module registers all 87
// plant/zombie models (side-effect imports) and re-exports the shared API.
import './models3d-plants-ranged.js';
import './models3d-plants-combat.js';
import './models3d-plants-support.js';
import './models3d-zombies-infantry.js';
import './models3d-zombies-special.js';

export * from './models3d-shared.js';
