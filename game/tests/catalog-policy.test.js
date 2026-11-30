import test from 'node:test';
import assert from 'node:assert/strict';
import {availableCatalogs,selectedCatalog,catalogCards} from '../catalog-policy.js';
import {CLASSIC_PLANTS} from '../classic-plants.js';
import {RESERVE_PLANTS,RESERVE_ZOMBIES} from '../reserve-cards.js';
import {ALMANAC_PLANTS,ALMANAC_ZOMBIES} from '../almanac-cards.js';
import {MELEE_PLANTS,MELEE_ZOMBIES} from '../melee-cards.js';
test('unselected mode allows both previews, selected faction exposes only its own catalog',()=>{assert.deepEqual(availableCatalogs(null),['plants','zombies']);for(const team of ['plants','zombies']){assert.deepEqual(availableCatalogs(team),[team]);assert.equal(selectedCatalog('plants',team),team);assert.equal(selectedCatalog('zombies',team),team);}});
test('catalogs include every currently configured card without crossing faction identities',()=>{assert.deepEqual(catalogCards('zombies'),['normal','charger','shield','shell','mire-zombie','classic-newspaper','classic-pole-vaulting','male-cartoon-zombie','classic-imp','classic-zomboni','chibi-zombie',...Object.keys(RESERVE_ZOMBIES),...Object.keys(ALMANAC_ZOMBIES),...Object.keys(MELEE_ZOMBIES)]);assert.deepEqual(catalogCards('plants'),['pea','frost','bloom','nut','woodland-mushroom','umber-mushroom','snapping-vine','classic-doom-shroom',...Object.keys(CLASSIC_PLANTS),'classic-potato-mine',...Object.keys(RESERVE_PLANTS),...Object.keys(ALMANAC_PLANTS),...Object.keys(MELEE_PLANTS)]);for(const k of catalogCards('plants'))assert.equal(catalogCards('zombies').includes(k),false);});
