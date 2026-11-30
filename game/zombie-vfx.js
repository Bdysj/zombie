import * as T from './three.js';
import {RULES,cellX,laneZ} from './config.js';
import {footprint,footprintRadius} from './board-occupancy.js';
export class ZombieVFX{
 constructor(world){
  this.world=world;
  this.tileGeometry=new T.PlaneGeometry(RULES.cell-.16,RULES.laneGap-.18).rotateX(-Math.PI/2);
  this.bodyTiles=new T.InstancedMesh(this.tileGeometry,new T.MeshBasicMaterial({color:0xffcc70,transparent:true,opacity:.29,depthWrite:false,toneMapped:false}),RULES.lanes*RULES.cols);
  this.pathTiles=new T.InstancedMesh(this.tileGeometry,new T.MeshBasicMaterial({color:0xff8a42,transparent:true,opacity:.44,depthWrite:false,toneMapped:false}),RULES.lanes*RULES.cols);
  for(const tiles of [this.bodyTiles,this.pathTiles]){
   tiles.count=0;tiles.frustumCulled=false;tiles.instanceMatrix.setUsage(T.DynamicDrawUsage);world.scene.add(tiles);
  }
  this.tileMatrix=new T.Matrix4();
 }
 update(b){
  const body=new Map(),path=new Map(),key=({lane,col})=>lane*RULES.cols+col;
  for(const unit of b.zombies){
   if(unit.hp<=0||unit.knockFlight)continue;
   if(footprintRadius(unit))for(const cell of footprint(unit))body.set(key(cell),cell);
   if(unit.mode==='chargeWindup'&&unit.charge)for(const cell of unit.charge.cells)path.set(key(cell),cell);
  }
  this.showTiles(this.bodyTiles,body,.108);
  this.showTiles(this.pathTiles,path,.113);
 }
 showTiles(tiles,cells,height){
  tiles.count=0;
  for(const {lane,col} of cells.values()){
   this.tileMatrix.makeTranslation(cellX(col),height,laneZ(lane));tiles.setMatrixAt(tiles.count++,this.tileMatrix);
  }
  tiles.instanceMatrix.needsUpdate=true;
 }
 clear(){this.bodyTiles.count=this.pathTiles.count=0;}
 dispose(){
  this.clear();this.tileGeometry.dispose();
  for(const tiles of [this.bodyTiles,this.pathTiles]){this.world.scene.remove(tiles);tiles.material.dispose();tiles.dispose();}
 }
}
