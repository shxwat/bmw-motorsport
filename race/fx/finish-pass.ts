import * as THREE from 'three';
/** One HDR resolve: restrained highlight bloom and peripheral motion at speed. */
export function createFinishPass(renderer: THREE.WebGLRenderer) {
  const size = new THREE.Vector2();
  const target = new THREE.WebGLRenderTarget(1, 1, {
    type: renderer.extensions.has('EXT_color_buffer_float')
      ? THREE.HalfFloatType
      : THREE.UnsignedByteType,
    samples: 2,
    depthBuffer: true,
  });
  const uniforms = {
    sceneColor: { value: target.texture },
    pixel: { value: new THREE.Vector2() },
    speed: { value: 0 },
    boost: { value: 0 },
    impact: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms,
    vertexShader: `varying vec2 uvScreen;void main(){uvScreen=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: `
 varying vec2 uvScreen;uniform sampler2D sceneColor;uniform vec2 pixel;uniform float speed;uniform float boost;uniform float impact;
 void main(){
  vec2 uv=uvScreen,dir=uv-vec2(.5,.49);float edge=smoothstep(.19,.65,length(dir));
  float motion=smoothstep(18.,65.,speed)*edge*(.009+boost*.026);
  vec3 color=texture2D(sceneColor,uv).rgb*.6;
  color+=texture2D(sceneColor,uv-dir*motion).rgb*.25;
  color+=texture2D(sceneColor,uv-dir*motion*2.).rgb*.15;
  vec3 glow=vec3(0.);glow+=max(vec3(0.),texture2D(sceneColor,uv+pixel*vec2(3.,2.)).rgb-vec3(1.7));
  glow+=max(vec3(0.),texture2D(sceneColor,uv+pixel*vec2(-3.,2.)).rgb-vec3(1.7));
  glow+=max(vec3(0.),texture2D(sceneColor,uv+pixel*vec2(2.,-3.)).rgb-vec3(1.7));
  glow+=max(vec3(0.),texture2D(sceneColor,uv+pixel*vec2(-2.,-3.)).rgb-vec3(1.7));
  color+=glow*(.045+boost*.025);color+=vec3(.015,.07,.12)*boost*edge;
  color*=mix(vec3(.97,1.,1.035),vec3(1.025,1.007,.975),smoothstep(.02,1.2,dot(color,vec3(.2126,.7152,.0722))));
  gl_FragColor=vec4(color,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb=(gl_FragColor.rgb-.5)*1.045+.5;
  gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(.65,.12,.055),impact*edge*.3);
  gl_FragColor.rgb*=1.-smoothstep(.3,.83,length((uv-.5)*vec2(.9,1.)))*.18;
 }`,
  });
  let quality: 'auto' | 'high' | 'performance' = 'auto';
  const scene = new THREE.Scene(),
    camera = new THREE.Camera();
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material));
  return {
    setQuality(value: typeof quality) {
      quality = value;
      target.samples = value === 'high' ? 4 : 2;
      target.dispose();
    },
    render(world: THREE.Scene, view: THREE.Camera, speed: number, boost = 0, impact = 0) {
      if (quality === 'performance') {
        renderer.render(world, view);
        return;
      }
      renderer.getDrawingBufferSize(size);
      if (target.width !== size.x || target.height !== size.y) {
        target.setSize(size.x, size.y);
        uniforms.pixel.value.set(1 / size.x, 1 / size.y);
      }
      uniforms.speed.value = Math.abs(speed);
      uniforms.boost.value = boost;
      uniforms.impact.value = impact;
      renderer.setRenderTarget(target);
      renderer.render(world, view);
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
    },
  };
}
