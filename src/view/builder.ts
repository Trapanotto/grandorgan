import * as T from 'three'
import { hall, hallCentre, caseScale } from './scale.ts'

// A batch per primitive keeps the cost of repeated details independent
// of the number of seats, mouldings, drawknobs and pipe mouths.
const shapes = {
  box: new T.BoxGeometry(),
  tube: new T.CylinderGeometry(0.5, 0.5, 1, 36, 1, true),
  throat: new T.CylinderGeometry(0.476, 0.476, 1, 36, 1, true).scale(-1, 1, 1),
  reflector: new T.LatheGeometry(
    [
      [0, -0.59],
      [0.095, -0.584],
      [0.198, -0.54],
      [0.307, -0.46],
      [0.412, -0.31],
      [0.486, -0.106],
      [0.5, -0.028],
      [0.5, 0.018],
      [0.489, 0.057],
      [0.334, 0.128],
      [0.091, 0.17],
      [0, 0.17],
    ].map((p) => new T.Vector2(...p)),
    32,
  ),
  round: new T.CylinderGeometry(0.5, 0.5, 1, 24),
  taper: new T.CylinderGeometry(0.5, 0.11, 1, 16),
  bead: new T.SphereGeometry(0.5, 10, 7),
  arch: new T.TorusGeometry(1, 0.044, 8, 40, Math.PI),
  curve: new T.TorusGeometry(1, 0.13, 8, 32, Math.PI),
  ring: new T.TorusGeometry(1, 0.1, 8, 20),
}
type Shape = keyof typeof shapes
export type XYZ = [number, number, number]
type Entry = { pose: T.Matrix4; colour: T.Color }
// The facade also receives a radiance probe from the actual hall.
export function surface(kind: number) {
  return new T.ShaderMaterial({
    uniforms: {
      kind: { value: kind },
      reflectedHall: { value: null },
      probeActive: { value: 0 },
      stageMap: { value: null },
      stageLight: { value: new T.Matrix4() },
      shadowStep: { value: 0 },
      probeOrigin: { value: new T.Vector3() },
      auditorium: { value: new T.Vector4(58 / hall.width, hallCentre, 58 / hall.length, caseScale.y) },
    },
    vertexShader: `
      varying vec3 pos, norm, tint, local;
      void main(){
        mat4 m=modelMatrix*instanceMatrix;
        pos=(m*vec4(position,1.)).xyz;
        local=position;
        norm=normalize(mat3(m)*(normal/vec3(dot(m[0].xyz,m[0].xyz),dot(m[1].xyz,m[1].xyz),dot(m[2].xyz,m[2].xyz))));
        tint=instanceColor;
        gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
      }`,
    fragmentShader: `
      varying vec3 pos,norm,tint,local;
      uniform float kind;
      uniform vec4 auditorium;
      uniform sampler2D stageMap;
      uniform mat4 stageLight;
      uniform float shadowStep;
      uniform float probeActive;
      float stageShadow(vec3 point,vec3 n){
        vec4 projected=stageLight*vec4(point+n*.017,1.);
        if(projected.w<=0.)return 0.;
        vec3 uv=projected.xyz/projected.w*.5+.5;
        float edge=max(abs(uv.x-.5),abs(uv.y-.5));
        if(edge>=.5||uv.z>=1.||uv.z<0.)return 0.;
        float blocked=0.;
        vec2 ray=vec2(.41,.13);
        for(int i=0;i<8;i++){
          float z=textureLod(stageMap,uv.xy+ray*shadowStep,0.).r;
          blocked+=step(z+.00011,uv.z);
          ray=mat2(-.83,.76,-.76,-.83)*ray;
        }
        return blocked*.125*(1.-smoothstep(.38,.5,edge));
      }
      uniform vec3 probeOrigin;
      uniform samplerCube reflectedHall;
      // Parallax-corrected sampling. The wall is an ellipse with the same
      // axes as the auditorium. Clip rays at the arena floor and roof.
      vec3 hallLight(vec3 p,vec3 r,float blur){
        vec2 q=vec2(p.x,p.z-auditorium.y)*auditorium.xz;
        vec2 d=r.xz*auditorium.xz;
        float a=max(.00001,dot(d,d)), b=dot(d,q);
        float wall=(sqrt(max(0.,b*b+a*(841.-dot(q,q))))-b)/a;
        float cap=(r.y>0.?30.-p.y:p.y+1.7)/max(abs(r.y),.0001);
        vec3 ray=p+r*max(.25,min(cap,wall))-probeOrigin;
        return textureCube(reflectedHall,ray,blur).rgb;
      }
      float gauss(float f){return exp(-f*f);}
      void main(){
        vec3 N=normalize(norm);
        vec3 V=normalize(cameraPosition-pos);
        vec3 R=reflect(-V,N);
        float y=pos.y, x=abs(pos.x);
        float mainBeam=gauss(x/10.)*gauss((y-10.)/11.)*gauss(pos.z/8.);
        float spot=gauss((x-5.8)/2.8)*gauss((y-8.)/8.)*gauss(pos.z/6.);
        float glow=gauss((x-11.)/3.)*gauss((y-7.)/5.);
        vec2 room=vec2(pos.x*auditorium.x,(auditorium.y-pos.z)*auditorium.z);
        float level=y/auditorium.w;
        float radius=length(room);
        float angle=atan(room.x,room.y)*40.;
        float pool=.5+.5*cos(angle);
        float floorY=mod(level-3.2,3.05);
        float tier=(1.-smoothstep(12.04,12.54,level))*smoothstep(2.74,3.14,level);
        float lamp=.6+.4*cos(angle*4.+.09*sin(13.*pos.x));
        float balcony=tier*(.65+.35*pool)*gauss((floorY-2.55)/.78)*(.51+.81*lamp);
        float spill=tier*gauss((floorY-.54)/.52)*(.26+.74*pool);
        float arch=gauss((level-18.35)/.85)*pool;
        float outer=smoothstep(23.,26.7,radius)*smoothstep(9.,11.,max(x,pos.z));
        float front=max(0.,dot(N,normalize(vec3(0.,.45,1.))));
        float top=max(N.y,0.);
        float key=max(0.,dot(N,normalize(vec3(-.36,.78,.51))));
        float illum=.19+.37*key+.23*top+.36*glow+mainBeam*(.49+front*.55)+spot*.66;
        float footlights=gauss((y-.6)/2.9)*gauss((x-3.2)/2.4)*gauss(pos.z/6.);
        illum+=footlights*1.65+.4*gauss((y-4.)/.55)*mainBeam;
        float theatre=.081+.22*top+.1*key+2.86*balcony+1.19*spill+.67*arch;
        float wash=.5+.5*cos(angle*.5);
        theatre+=tier*.65*gauss((floorY-1.42)/1.26)*smoothstep(26.35,27.9,radius)*(.32+.68*wash);
        theatre+=.21*gauss((level-16.25)/2.8)*gauss((radius-28.)/.95);
        float flood=gauss((x-11.6)/4.9)*gauss((pos.z-4.)/5.4)*gauss((y-5.)/7.);
        illum+=.82*flood+.33*gauss((y-2.)/3.)*gauss((pos.z-13.)/4.);
        illum+=.3*gauss((y+1.)/2.)*gauss((pos.z-29.)/14.)*(.53+.47*cos(pos.x*1.36));
        illum+=.22*gauss((level-20.7)/3.5)*(.75+.25*cos(angle*.25));
        // White follow spots on the choir and spill on the arena carpet.
        float choir=gauss((x-12.)/4.7)*gauss((pos.z-7.9)/6.1)*gauss((y-3.)/4.5);
        float arena=gauss(x/13.8)*gauss((pos.z-17.5)/9.8);
        illum+=.48*choir+arena*gauss((y+1.29)/1.49)*(.77+.55*top);
        illum=mix(illum,theatre,outer);
        vec3 light=mix(vec3(1.,.68,.48),vec3(1.14,.99,.83),min(1.,mainBeam*1.5+balcony*.46));
        float white=clamp(.68*flood+choir*.86+balcony*.51+mainBeam*.41,0.,1.);
        light=mix(light,vec3(.97,1.01,1.03),white);
        vec3 col=tint*light*illum;
        if(kind==1.){
          float u=pos.x+pos.z*.67;
          float v=pos.y+pos.z*.24;
          if(x<1.2 && pos.z>3. && pos.z<4.7) {u=pos.y;v=pos.x;}
          float bend=sin(u*16.4+sin(v*2.9))+sin(u*7.8+v*.98)*2.6;
          float grain=sin(u*215.+bend*4.5+v*2.8)+.58*sin(u*485.+bend*10.);
          col*=.83+.066*grain+.082*sin(u*49.+bend*1.6);
          col+=.048*pow(max(R.z,0.),15.)*light;
        }
        if(kind==2. || kind==3.){
          float shine=gauss((R.x+.51)/.19)*1.45+gauss((R.x-.8)/.12)*1.24
             +gauss((R.x-.27)/.47)*.51+gauss((R.x+.8)/.04)*1.7;
          float line=gauss((R.x-.59)/.033)*1.7+gauss((R.x+.27)/.052)*1.2;
          float horizon=.36+.39*gauss((R.y+.48)/.44)+.36*gauss((R.y-.48)/.13)+.38*gauss((R.y+.12)/.083);
          float across=gauss((level-6.)/1.55)+.78*gauss((level-14.4)/2.45);
          vec3 sky=mix(vec3(.42,.58,.86),vec3(1.,.58,.19),clamp(across+.17,0.,1.));
          float env=.09+horizon*(shine+.26+line)*(.36+.64*max(0.,R.z));
          if(kind==2.) {
            float shineBand=.4+1.2*gauss((y-12.3)/1.46)+.8*gauss((y-6.3)/1.8);
            col=tint*(sky*pow(env,1.46)*shineBand*(.62+mainBeam+.39*spot)+.035*illum);
            col+=vec3(1.,.84,.57)*gauss((R.x-.29)/.12)*gauss((R.y-.12)/.76)*shineBand;
            col+=vec3(.95,.7,.38)*(.12*spot+.15*pow(1.-abs(dot(V,N)),3.));
            col*=.86+.14*cos(8.*local.y);
            float golden=gauss((x-3.)/.82)+gauss((x-8.3)/.8);
            float face=(1.-smoothstep(2.6,4.,pos.z))*smoothstep(4.8,6.,y);
            col*=mix(vec3(1.),vec3(1.18,.84,.51),face*golden);
            col*=1.-face*.72*smoothstep(14.2,18.7,y);
            col*=1.-.65*face*(1.-smoothstep(7.1,9.5,y))*(1.-min(1.,golden));
            col+=face*vec3(.26,.108,.04)*gauss((y-7.6)/1.35)*golden;
            float patina=y*118.+x*68.;
            col*=.965+.035*sin(patina)*(1.-smoothstep(.7,3.,fwidth(patina)));
          } else col=col*.65+tint*env*(.39+.34*illum)+.12*line*mainBeam;
          if(probeActive>.5){
            float grazing=pow(1.-clamp(abs(dot(V,N)),0.,1.),4.);
            vec3 bounced=hallLight(pos,R,kind==2.?1.25:1.85);
            vec3 metal=mix(tint,vec3(1.),grazing*.45);
            float strength=kind==2.?.49:.31;
            col=col*(1.-strength*.59)+metal*bounced*(strength+grazing*.15)*2.1;
          }
        }
        if(kind==4.) col=tint*2.;
        if(kind==5.){
          float nap=.5+.5*cos(74.*local.x+sin(local.y*4.));
          float fuzz=pow(1.-abs(dot(N,V)),2.45);
          float fiber=fract(sin(dot(floor(pos.xy*680.+pos.z*850.),vec2(13.3,7.8)))*7373.);
          col*=.88+.11*nap+.086*fiber;
          col+=tint*vec3(1.,.63,.46)*fuzz*min(1.,illum+.12)*.38;
          col*=1.-.32*gauss((local.y+.38)/.08);
        }
        if(kind==6.){
         float rim=smoothstep(.32,.51,length(local.xz));
         vec3 upLight=mix(vec3(.58,.37,.26),vec3(1.,.93,.81),.5+.5*R.y);
         col=tint*(.46+.27*gauss((radius-12.)/6.)+.13*cos(angle*.15))*upLight;
         col+=vec3(.26,.08,.031)*gauss((pos.z-13.)/5.);
         col*=1.-rim*.39;
        }
        col+=outer*vec3(.15,.048,.014)*arch*gauss((radius-28.)/1.4);
        col+=tier*outer*vec3(.45,.22,.105)*gauss((floorY-2.82)/.27)*pool*gauss((radius-28.)/1.2);
        // Soft shadows in the recess under the key bed and around the plinth.
        float desk=gauss(x/.91)*gauss((pos.z-3.91)/.64);
        float ledge=gauss((y-1.16)/.25)*gauss((pos.z-3.84)/.15);
        col*=1.-desk*.6*gauss((y-.64)/.35);
        col*=1.-desk*.73*gauss((y-.1)/.08);
        col*=1.-.54*gauss((x-1.12)/.26)*gauss((pos.z-3.42)/.54);
        col+=vec3(.105,.08,.044)*ledge*gauss(x/.52);
        col*=1.-.55*gauss((y-.14)/.06)*gauss((pos.z-1.43)/2.);
        col*=1.-.62*gauss((x-5.4-.85*y)/.8)*gauss((pos.z-11.+y*1.79)/1.5);
        col*=1.-.45*gauss((y-3.98)/.25)*gauss((pos.z-1.46)/.61);
        col*=1.-.44*gauss((level-15.53)/.42)*mainBeam;
        if(kind!=4.){
          col*=1.-outer*.58*smoothstep(12.2,16.,level);
          // Pool of light in the aisles and contact shade under the three
          // blocks of portable chairs. Keep the brass rails out of the mask.
          if(y<-.61 && x<14. && pos.z>16.){
            float row=(pos.z-22.85)/.846;
            float chairs=gauss((row-11.5)/19.)*smoothstep(-1.,0.,row)*(1.-smoothstep(23.,24.,row));
            float edge=7.85+3.62*sin(clamp(row/19.,0.,1.)*3.14159);
            float wings=smoothstep(5.58,6.3,x)*(1.-smoothstep(edge-.36,edge+.28,x))*(1.-smoothstep(18.9,20.,row));
            float block=chairs*(wings+1.-smoothstep(3.88,4.4,x));
            float carpet=1.-smoothstep(-1.59,-1.24,y);
            float spill=gauss((x-5.)/.88)*gauss((row-6.)/19.);
            float edgeFade=(1.-smoothstep(10.5,14.,x))*smoothstep(16.,20.,pos.z);
            col*=1.+carpet*edgeFade*(.66+.72*spill-block*1.48);
            col+=carpet*edgeFade*spill*vec3(.032,.009,.002);
            col*=1.-.48*block*edgeFade*(1.-smoothstep(-1.52,-.87,y));
          }
          if(shadowStep>0. && pos.z<22.)col*=1.-.52*stageShadow(pos,N)*(1.-smoothstep(18.,22.,pos.z));
        }
        // Conserve brightness of small lamps at the rear.
        float fog=1.-exp(-.000048*dot(pos-cameraPosition,pos-cameraPosition));
        col=mix(col,vec3(.009,.007,.008),fog*.46);
        if(kind!=4.){
          vec3 high=max(col-.76,0.);
          col=min(col,.76)+.24*high/(high+.24);
        }
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`,
  })
}

export class Builder {
  group = new T.Group()
  batches = new Map<string, Entry[]>()
  basis = new T.Matrix4()
  frame(at: XYZ, yaw: number, build: () => void) {
    const saved = this.basis
    this.basis = saved.clone().multiply(new T.Matrix4().makeRotationY(yaw).setPosition(...at))
    build()
    this.basis = saved
  }
  add(shape: Shape, colour: string, at: XYZ, size: XYZ, kind = 0, rotation: XYZ = [0, 0, 0]) {
    const pose = new T.Matrix4().compose(
      new T.Vector3(...at),
      new T.Quaternion().setFromEuler(new T.Euler(...rotation)),
      new T.Vector3(...size),
    )
    pose.premultiply(this.basis)
    const key = shape + ':' + kind
    if (!this.batches.has(key)) this.batches.set(key, [])
    this.batches.get(key)!.push({ pose, colour: new T.Color(colour) })
  }
  bar(colour: string, x: number, y: number, z: number, w: number, h: number, d: number, kind = 0) {
    this.add('box', colour, [x, y, z], [w, h, d], kind)
  }
  beam(colour: string, a: XYZ, b: XYZ, width: number, kind = 3) {
    const v = new T.Vector3(...b).sub(new T.Vector3(...a))
    const rot = new T.Euler().setFromQuaternion(
      new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), v.clone().normalize()),
    )
    this.add(
      'round',
      colour,
      [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2],
      [width, v.length(), width],
      kind,
      [rot.x, rot.y, rot.z],
    )
  }
  finish() {
    const materials = new Map<number, T.Material>()
    for (const [name, batch] of this.batches) {
      const [shape, k] = name.split(':')
      if (!materials.has(+k)) materials.set(+k, surface(+k))
      const mesh = new T.InstancedMesh(shapes[shape as Shape], materials.get(+k)!, batch.length)
      batch.forEach((item, i) => {
        mesh.setMatrixAt(i, item.pose)
        mesh.setColorAt(i, item.colour)
      })
      this.group.add(mesh)
    }
    return this.group
  }
}
export const gold = '#d19a4d',
  brass = '#9b5c24',
  pale = '#ffdc8c',
  oak = '#61301b',
  ebony = '#1a0c0a'
export function label(text: string, w: number, h: number, colour = '#ffd993', font = 'Georgia') {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = Math.round((1024 * h) / w)
  const ctx = canvas.getContext('2d')!
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = colour
  ctx.font = 'bold ' + canvas.height * 0.78 + 'px ' + font
  ctx.fillText(text, 512, canvas.height * 0.54, 1000)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  return new T.Mesh(
    new T.PlaneGeometry(w, h),
    new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
  )
}
