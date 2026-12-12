import * as T from 'three';

// Physical depth, in the same metres as the stage. Tap only the background
// when defocusing it so the fighter's silhouette doesn't bleed into the sky.
export function createLens(renderer) {
  const size = new T.Vector2();
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const available = renderer.extensions.has('EXT_color_buffer_float');
  let target;
  const u = {
    image: { value: null },
    depthImage: { value: null },
    planes: { value: new T.Vector2() },
    focus: { value: 6 },
    strength: { value: 0 },
    aspect: { value: 1 },
  };
  // Bake the same sixteen golden-angle offsets once, rather than evaluating
  // sin, cos and sqrt for every tap of every out-of-focus pixel.
  const taps = Array.from({length:16}, (_,i) => {
    const n = i+.5, r = Math.sqrt(n/16), angle = n*2.39996;
    return `{
      vec2 p=v+radius*vec2(${(r*Math.cos(angle)).toFixed(9)},${(r*Math.sin(angle)).toFixed(9)});
      float w=smoothstep(focus+1.,focus+3.,zAt(p));
      total+=texture2D(image,p).rgb*w;
      mass+=w;
    }`;
  }).join('\n');
  const quad = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: u,
      depthWrite: false,
      depthTest: false,
      vertexShader: `varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader: `varying vec2 v;
    uniform sampler2D image,depthImage;
    uniform vec2 planes;
    uniform float focus,strength,aspect;
    float zAt(vec2 p){
      return planes.x*planes.y/mix(planes.y,planes.x,texture2D(depthImage,p).r);
    }
    void main(){
      float z=strength>.008 ? zAt(v) : 0.;
      float blur=smoothstep(focus+1.3,focus+10.,z)*strength;
      vec3 total=texture2D(image,v).rgb;
      if(blur>.008){
        vec2 radius=vec2(1./aspect,1.)*blur*.0053;
        float mass=1.;
        ${taps}
        total/=mass;
      }
      gl_FragColor=vec4(total,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
    }),
  );
  return function render(scene, eye, mix, ultra) {
    if (!available || !ultra) {
      if (target) {
        target.dispose();
        target = null;
        u.image.value = u.depthImage.value = null;
      }
      renderer.render(scene, eye);
      return;
    }
    renderer.getDrawingBufferSize(size);
    if (!target)
      target = new T.WebGLRenderTarget(size.x, size.y, {
        type: T.HalfFloatType,
        depthTexture: new T.DepthTexture(size.x, size.y),
        samples: 2,
        // Only the resolved image and depth texture are sampled after the scene pass.
        storeMultisampledDepthBuffer: false,
      });
    target.setSize(size.x, size.y);
    // The lens cannot reach the blur cutoff below this strength.
    target.resolveDepthBuffer = mix > .008;
    renderer.setRenderTarget(target);
    renderer.render(scene, eye);
    renderer.setRenderTarget(null);
    u.image.value = target.texture;
    u.depthImage.value = target.depthTexture;
    u.focus.value = eye.position.z / Math.max(0.65, eye.matrixWorld.elements[10]);
    u.strength.value = mix;
    u.planes.value.set(eye.near, eye.far);
    u.aspect.value = eye.aspect;
    renderer.render(quad, camera);
  };
}
