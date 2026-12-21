// Names of the joints, floating beside the body.
import {Vector3} from 'three'
import {names} from '../body/mannequin.js'
import {say} from './language.js'

export function createLabels(host,bones,camera){
  const point=new Vector3(),other=new Vector3()
  const tags=names.flatMap(([bone,,pair,up=0])=>(pair?['L','R']:['']).map(side=>{
    const tag=document.createElement('span')
    tag.className=side==='L'?'left':side==='R'?'right':''
    host.append(tag)
    const twin=side&&bones[bone+(side==='L'?'R':'L')]
    return {tag,up,bone:bones[bone+side],twin,key:'bone.'+bone,foot:side&&(side==='L'?'foot.left':'foot.right')}
  }))
  return {
    translate(){for(const {tag,key,foot} of tags)tag.textContent=say(key)+(foot?' '+say(foot):'')},
    draw(visible){
      host.hidden=!visible
      if(!visible)return
      const middle=other.setFromMatrixPosition(bones.Hips.matrixWorld).project(camera).x
      for(const {tag,up,bone,twin} of tags){
        point.set(0,up,0).applyMatrix4(bone.matrixWorld)
        // From the side, the far limb is behind the near one: name only the near.
        const far=twin&&other.setFromMatrixPosition(twin.matrixWorld).distanceTo(camera.position)
        tag.hidden=!!twin&&far<point.distanceTo(camera.position)-.1
        point.project(camera)
        tag.style.left=50+50*point.x+'%';tag.style.top=50-50*point.y+'%'
        tag.dataset.at=!twin?'middle':point.x<middle?'before':'after'
      }
    },
  }
}
