import * as T from 'three'

// Reconstruct camera-space positions from the actual scene depth. Close
// recesses receive more contact shading than broad, unoccluded surfaces.
export function finish(renderer: T.WebGLRenderer, camera: T.PerspectiveCamera, root: T.Scene) {
  const target = new T.WebGLRenderTarget(1, 1, {
    depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType),
    samples: Math.min(4, renderer.capabilities.maxSamples),
  })
  const screen = new T.Scene()
  const lens = new T.OrthographicCamera(-1, 1, 1, -1, 0, 2)
  const size = new T.Vector2()
  const shader = new T.ShaderMaterial({
    uniforms: {
      beauty: { value: target.texture },
      zmap: { value: target.depthTexture },
      inv: { value: camera.projectionMatrixInverse },
      size: { value: size },
    },
    vertexShader: `
      varying vec2 coord;
      void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}
    `,
    fragmentShader: `
      varying vec2 coord;
      uniform sampler2D beauty,zmap;
      uniform mat4 inv;
      uniform vec2 size;
      vec3 pointAt(vec2 uv){
        vec4 p=inv*vec4(uv*2.-1.,texture2D(zmap,uv).r*2.-1.,1.);
        return p.xyz/p.w;
      }
      void main(){
        vec3 p=pointAt(coord);
        vec3 normal=normalize(cross(dFdx(p),dFdy(p)));
        float grain=fract(52.982*(fract(dot(gl_FragCoord.xy,vec2(.06711,.005838)))));
        vec3 colour=texture2D(beauty,coord).rgb;
        float occlusion=0.;
        vec3 halo=vec3(0.);
        float radius=clamp(-p.z*.014,.025,.48);
        float pixels=clamp(size.y*.027,10.,40.);
        float a=grain*3.14159;
        vec2 ray=vec2(cos(a),sin(a));
        for(int i=0;i<16;i++){
          float r=(float(i)+.65)/16.;
          vec2 offset=ray*(1.+pixels*r*r)/size;
          vec3 d=pointAt(coord+offset)-p;
          float dist=length(d)+.000001;
          float incidence=max(0.,dot(normal,d)/dist-.09);
          occlusion+=incidence*(1.-smoothstep(0.,radius,dist));
          vec3 nearColour=texture2D(beauty,coord+offset).rgb;
          halo+=max(nearColour-.63,0.)*(1.-.55*r);
          ray=mat2(-.737,.675,-.675,-.737)*ray;
        }
        colour*=clamp(1.-occlusion*.128,.43,1.);
        colour+=halo*vec3(.046,.032,.022);
        colour*=1.018;
        colour+=vec3(.0011,.00125,.0016);
        gl_FragColor=vec4(colour,1.);
        #include <colorspace_fragment>
        gl_FragColor.rgb+=vec3((grain-.5)*.012);
      }
    `,
  })
  screen.add(new T.Mesh(new T.PlaneGeometry(2, 2), shader))
  return () => {
    renderer.getDrawingBufferSize(size)
    target.setSize(size.x, size.y)
    renderer.setRenderTarget(target)
    renderer.render(root, camera)
    renderer.setRenderTarget(null)
    renderer.render(screen, lens)
  }
}
