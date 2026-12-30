import { ShaderChunk, ShaderLib, Vector4 } from 'three';

/**
 * **The light of the phone she takes a selfie with**, in every lit material:
 * the glow of its screen on her while she holds it up in the dark, and its
 * flash. `selfie/phoneLight.ts` says when and how bright. It is no light of
 * three's, and it is there from the start, so nothing is compiled for it.
 *
 * It is all on her face, less on whatever is further off, and nothing a few
 * metres behind her: the dark there stays dark. The picture is seen from where
 * the light is, so nothing it falls on is in the shadow of anything.
 */
export const phoneLight = {
  /** Where it is, and how bright on her face, in shares of what each thing's own colour is: 0 is off. */
  at: new Vector4(),
  /** x: from it to her face, metres. y: how much of it falls on what is as bright already, 0 to 1: the rest only fills the dark up. */
  look: new Vector4(1, 0, 0, 0),
} as const;
// three asks a uniform's value for a clone of itself: these hand over themselves.
phoneLight.at.clone = () => phoneLight.at;
phoneLight.look.clone = () => phoneLight.look;

const LIGHT = /* glsl */ `
#if defined( RE_Direct )
if (phoneAt.w > 0.0) {
  vec3 phoneWay = phoneAt.xyz - cameraPosition - geometryPosition * mat3(viewMatrix);
  float phoneFar = length(phoneWay);
  float phoneGone = phoneFar / phoneLook.x;
  float phoneLit = phoneAt.w * 1.2 / (1.0 + 0.2 * phoneGone * phoneGone * phoneGone) * smoothstep(-0.1, 0.35, dot(geometryNormal, (viewMatrix * vec4(phoneWay, 0.0)).xyz) / phoneFar);
  const vec3 phoneEye = vec3(0.2126, 0.7152, 0.0722);
  float phoneWas = dot(reflectedLight.directDiffuse + reflectedLight.indirectDiffuse, phoneEye) / max(dot(material.BULB_ALBEDO, phoneEye), 0.001);
  reflectedLight.directDiffuse += material.BULB_ALBEDO * vec3(1.0, 0.98, 0.95) * phoneLit * max(phoneLook.y, 1.0 - phoneWas / max(phoneLit, 0.0001));
}
#endif
`;

/** Once, before anything is drawn, after `teachBulbLight`, whose words it uses, and after `teachHallLight`, whose dark it falls into. */
export function teachPhoneLight(): void {
  if (ShaderChunk.lights_pars_begin.includes('phoneAt')) return;
  ShaderChunk.lights_pars_begin += '\nuniform vec4 phoneAt;\nuniform vec4 phoneLook;\n';
  ShaderChunk.lights_fragment_end += LIGHT;
  for (const name of ['toon', 'physical', 'standard', 'lambert', 'phong'] as const) {
    Object.assign(ShaderLib[name]!.uniforms, { phoneAt: { value: phoneLight.at }, phoneLook: { value: phoneLight.look } });
  }
}
