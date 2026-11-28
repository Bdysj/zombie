import test from 'node:test';
import assert from 'node:assert/strict';
import {availableCatalogs,selectedCatalog,catalogCards} from '../catalog-policy.js';
test('unselected mode allows both previews, selected faction exposes only its own catalog',()=>{assert.deepEqual(availableCatalogs(null),['plants','zombies']);for(const team of ['plants','zombies']){assert.deepEqual(availableCatalogs(team),[team]);assert.equal(selectedCatalog('plants',team),team);assert.equal(selectedCatalog('zombies',team),team);}});
test('catalogs include every currently configured card without crossing faction identities',()=>{assert.deepEqual(catalogCards('zombies'),['normal','charger','shield','shell']);assert.deepEqual(catalogCards('plants'),['pea','frost','bloom','nut','rime','forge']);for(const k of catalogCards('plants'))assert.equal(catalogCards('zombies').includes(k),false);});
