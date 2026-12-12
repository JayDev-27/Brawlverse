// Both the selection studio and the arenas use the same surface response.
export function finish(material, name, studio = false) {
  if (material.name.startsWith('Regalia_')) return;
  const armor = name === 'Kael';
  const stone = name === 'Bramm';
  for (const texture of [material.map, material.normalMap, material.specularIntensityMap]) {
    if (texture) texture.anisotropy = 8;
  }
  material.normalScale.multiplyScalar(stone ? 1.26 : 1.1);
  if (stone) material.specularColor?.setScalar(.92);
  if (studio && (name === 'Nyx' || stone)) material.color.multiplyScalar(.57);
  if (!studio) material.color.multiplyScalar({ Kael: 1.52, Nyx: .65, Bramm: .95, Zephra: .79 }[name]);
  material.customProgramCacheKey = () => 'fighter-' + name;
  material.onBeforeCompile = (shader) => {
    // Recover local gloss from the grayscale artwork in the specular maps.
    // Their alpha alone is uniform across cloth, skin and polished plates.
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
      #include <map_fragment>
      float polish = 0.;
      #ifdef USE_SPECULARINTENSITYMAP
        polish = smoothstep(.075,.74,texture2D(specularIntensityMap,vSpecularIntensityMapUv).r);
      #endif
      float warmth = smoothstep(.012,.15,diffuseColor.r-diffuseColor.b);
      float skinWeight = ${armor || stone ? '0.' : 'warmth*(1.-polish)'};
      float plate = ${armor ? '.32+.55*polish' : stone ? '0.' : '.68*polish*polish'};
      float grain = 0.;
      #ifdef USE_MAP
        vec2 thread = vMapUv * 2100.;
        float detail = 1. - smoothstep(.9,3.,length(fwidth(thread)));
        grain = detail*sin(thread.x)*cos(thread.y);
      #endif
    `).replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      roughnessFactor = clamp(${stone ? '.66 - .22*diffuseColor.g' : '.74-.34*polish-.12*plate-.15*skinWeight'}+.043*grain,.26,.84);
    `).replace('#include <metalnessmap_fragment>', `
      #include <metalnessmap_fragment>
      metalnessFactor = plate;
    `).replace('#include <opaque_fragment>', `
      float facingEye = clamp(dot(normal,normalize(vViewPosition)),0.,1.);
      float rim = pow(1.-facingEye,3.35);
      vec3 edge=mix(vec3(.14,.34,.57),vec3(.68,.31,.12),smoothstep(-.5,.6,normal.x));
      outgoingLight += edge*rim*(.32+.33*max(normal.y,0.)+.22*plate);
      outgoingLight += skinWeight*diffuseColor.rgb*vec3(.38,.16,.105)*(1.-facingEye);
      #include <opaque_fragment>`);
  };
}
