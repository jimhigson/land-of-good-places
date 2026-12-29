import { Quaternion, Vector3, type Object3D } from 'three';

const hand = new Vector3();
const way = new Vector3();
const turn = new Quaternion();

/** His arm, turned so that his hand is out along `to` from his shoulder, in his middle's frame. */
export function reachOut(arm: Object3D, palm: Object3D, atRest: Readonly<Quaternion>, to: Readonly<Vector3>, amount: number): void {
  hand.copy(palm.position).normalize();
  way.copy(to).normalize();
  arm.quaternion.copy(atRest).slerp(turn.setFromUnitVectors(hand, way), amount);
}
