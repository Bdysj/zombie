import test from 'node:test';
import assert from 'node:assert/strict';
import {Group,OrthographicCamera,Plane,Raycaster,Scene,Vector2,Vector3} from '../three.js';
import {GardenRenderer} from '../world.js';
import {RULES,cellX,laneZ} from '../config.js';
import {ARENA_FLOOR,BOARD_MIN_X,BOARD_MAX_X,ROOM_ARENA} from '../arena-layout.js';

function fixture(){
  const item=()=>({root:new Group()});
  const side=()=>({core:item(),towers:[item(),item(),item()]});
  const host={clientWidth:1,clientHeight:1};
  const domElement={getBoundingClientRect:()=>({left:17,top:174,width:host.clientWidth,height:host.clientHeight})};
  return Object.assign(Object.create(GardenRenderer.prototype),{
    host,renderer:{domElement,setSize(){}},arena:ROOM_ARENA,clashView:true,
    camera:new OrthographicCamera(),cameraTarget:new Vector3(),baseCamera:new Vector3(),
    scene:new Scene(),pointer:new Vector2(),ray:new Raycaster(),
    boardPlane:new Plane(new Vector3(0,1,0),-ARENA_FLOOR),
    fortress3d:{plants:side(),zombies:side()},
    actors:{entries:new Map([[1,item()]]),shots:new Map([[2,item()]])},
  });
}

test('card battle fills wide views, preserves model proportions and picks all four corners after resizing',()=>{
  const world=fixture();
  for(const team of ['plants','zombies']){
    world.setPerspective(team);
    for(const [w,h] of [[2014,398],[1246,327],[1406,457],[900,580]]){
      Object.assign(world.host,{clientWidth:w,clientHeight:h});
      world.resize();
      const screen=(x,z)=>new Vector3(x,ARENA_FLOOR,z).applyMatrix4(world.scene.matrixWorld).project(world.camera);
      const width=Math.abs(screen(BOARD_MAX_X,0).x-screen(BOARD_MIN_X,0).x)/2;
      assert.ok(width>=.68&&width<=.8);
      for(const x of [BOARD_MIN_X-.35,BOARD_MAX_X+.35]){
        assert.ok(Math.abs(screen(x,0).x)+2*h/(w*world.camera.top*2)<1);
      }
      for(const lane of [0,RULES.lanes-1])for(const col of [0,RULES.cols-1]){
        const p=screen(cellX(col),laneZ(lane));
        assert.ok(Math.abs(p.x)<1&&Math.abs(p.y)<1);
        const x=17+(p.x+1)*w/2,y=174+(1-p.y)*h/2;
        const picked=world.pick(x,y);
        assert.ok(picked?.lane===lane&&picked.col===col);
        const hit=world.arenaPoint(x,y);
        assert.ok(Math.hypot(hit.x-cellX(col),hit.z-laneZ(lane))<1e-6);
      }
      const px=w/(world.camera.right-world.camera.left),py=h/(world.camera.top-world.camera.bottom);
      const side=world.fortress3d[team];
      for(const {root} of [side.core,...side.towers,...world.actors.entries.values(),...world.actors.shots.values()]){
        assert.ok(Math.abs(px*root.scale.x-py)<1e-6);
      }
    }
  }
  world.clashView=false;
  Object.assign(world.host,{clientWidth:2014,clientHeight:398});
  world.resize();
  assert.equal(world.modelScaleX,1);
  assert.equal(world.cameraTarget.x,0);
});
