// Shared sphere geometry at two resolutions. The lighting, bands and penumbra
// are calculated at the surface, including when the camera crosses a ring plane.
function createGPU(canvas, gl, maps, sunImage, corona) {
  const T = THREE;
  const renderer = new T.WebGLRenderer({
    canvas,
    context: gl,
    alpha: true,
    antialias: true,
    premultipliedAlpha: true,
  });
  renderer.setClearColor(0, 0);
  const universe = new T.Scene(),
    cache = new Map();
  const textures = maps.map((im) => {
    const t = new T.Texture(im);
    t.wrapS = T.RepeatWrapping;
    t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    t.needsUpdate = true;
    return t;
  });
  const sphere = new T.SphereGeometry(1, 96, 64),
    smallSphere = new T.SphereGeometry(1, 40, 28);
  const rings = new T.RingGeometry(1.23, 2.2, 240);
  function starLayer(image) {
    const texture = new T.CanvasTexture(image);
    texture.colorSpace = T.SRGBColorSpace;
    const sprite = new T.Sprite(
      new T.SpriteMaterial({
        map: texture,
        blending: T.AdditiveBlending,
        transparent: true,
        depthWrite: false,
      }),
    );
    sprite.renderOrder = 2;
    universe.add(sprite);
    return sprite;
  }
  const star = starLayer(sunImage),
    rim = starLayer(corona);
  const vertex = `
 varying vec2 vUV;
 varying vec3 vNorm;
 varying vec3 vEye;
 varying vec3 vPoint;
 void main(){
  vec4 point=modelViewMatrix*vec4(position,1.);
  vPoint=position;
  vNorm=normalMatrix*normal;
  vEye=-point.xyz;
  vUV=uv;
  gl_Position=projectionMatrix*point;
 }`;
  const common = `
 varying vec2 vUV;
 varying vec3 vNorm;
 varying vec3 vEye;
 varying vec3 vPoint;
 uniform vec3 lightDir;
 uniform vec3 localSun;
 uniform vec3 tint;
 uniform float bands, opacity;
 float density(float distance){
   float t=(distance-1.23)/(.16+.066*bands);
   float edge=smoothstep(.0,.026,t)*(1.-smoothstep(.955,1.,t));
   float width=max(.01,fwidth(t));
   float base=.2+.155*cos(6.2831853*(t*bands-.5));
   float grain=.095*sin(t*437.)+.067*sin(121.79*t)+.06*cos(t*863.5);
   float bright=pow(max(0.,cos((t*bands-.43)*6.2831853)),10.);
   float level=mix(base+grain, .28, smoothstep(.003,.052,width))+.31*bright*(1.-smoothstep(.08,.27,width));
   return edge*clamp(level,0.,.98);
 }`;
  const surfaceFrag =
    common +
    `
 uniform sampler2D albedo;
 uniform float materialID;
 uniform float activity;
 void main(){
   vec3 N=normalize(vNorm);
   vec3 V=normalize(vEye);
   float mu=max(0.,dot(N,V));
   float rim=1.-mu;
   float light=dot(N,normalize(lightDir+vec3(0.,0.,.345)));
   vec3 col=texture2D(albedo,vUV).rgb;
   float day=pow(max(0.,light+.10),.69);
   float penumbra=1.;
   if (bands>0. && abs(localSun.y)>.01){
     float t=-vPoint.y/localSun.y;
     if (t>0.)penumbra-=.47*density(length(vPoint+t*localSun));
   }
   float glow=0.;
   if(materialID==2.)glow=smoothstep(.52,.98,col.r)*.88;
   if(materialID==7.)glow=smoothstep(.62,1.,col.b)*.87;
   float ambient=.064+.102*mu+.135*max(0.,-lightDir.z);
   vec3 C=col*mix(ambient+1.12*day*penumbra,1.14,glow);
   float spec=pow(max(0.,dot(reflect(-lightDir,N),V)),36.);
   if(materialID==1.||materialID==5.||materialID==6.) C+=spec*.36;
   C+=vec3(.008,.009,.038)*(1.-day);
   C+=tint*(pow(rim,2.7)*(.15+1.24*day+activity*.43)+.055*rim);
   C+=vec3(.99,.88,.78)*pow(rim,11.)*(.09+.77*day);
   gl_FragColor=vec4(C,opacity);
 }`;
  const ringFrag =
    common +
    `
 void main(){
   float d=length(vPoint.xy);
   float a=density(d);
   if(a<.018)discard;
   vec3 p=vec3(vPoint.x,0.,-vPoint.y);
   float ray=max(0.,-dot(p,localSun));
   float shadow=smoothstep(.92,1.1,length(p+localSun*ray));
   float view=abs(dot(normalize(vNorm),normalize(vEye)));
   a=1.-pow(1.-a,.59/max(.39,view));
   vec3 col=mix(vec3(.94,.88,.81),tint,.56)*(.85+.36*a);
   gl_FragColor=vec4(col*(.34+.66*shadow),a*opacity);
 }`;
  function newSystem(d) {
    const u = {
      lightDir: { value: new T.Vector3() },
      localSun: { value: new T.Vector3() },
      opacity: { value: 1 },
      albedo: { value: textures[d.i] },
      materialID: { value: d.i },
      tint: { value: new T.Color().setStyle(d.color).convertLinearToSRGB() },
      bands: { value: d.rings },
      activity: { value: 0 },
    };
    const surface = new T.Mesh(
      sphere,
      new T.ShaderMaterial({ uniforms: u, vertexShader: vertex, fragmentShader: surfaceFrag }),
    );
    const belt = new T.Mesh(
      rings,
      new T.ShaderMaterial({
        uniforms: u,
        vertexShader: vertex,
        fragmentShader: ringFrag,
        transparent: true,
        depthWrite: false,
        side: T.DoubleSide,
        forceSinglePass: true,
      }),
    );
    belt.rotation.x = -Math.PI * 0.5;
    belt.renderOrder = 3;
    surface.add(belt);
    universe.add(surface);
    return { u, surface, belt };
  }
  let prevW = 0,
    prevH = 0;
  return function draw({ bodies, sun, camera, width, height, pixelRatio }) {
    if (prevW !== width * pixelRatio || prevH !== height * pixelRatio) {
      prevW = width * pixelRatio;
      prevH = height * pixelRatio;
      renderer.setPixelRatio(pixelRatio);
      renderer.setSize(width, height, false);
    }
    rim.visible = star.visible = sun.opacity > 0.001;
    if (star.visible) {
      star.scale.setScalar(sun.radius * 20);
      star.material.opacity = sun.opacity;
      rim.scale.setScalar(sun.radius * 4);
      rim.material.rotation = -sun.angle;
      rim.material.opacity = sun.opacity * sun.flare;
    }
    for (let m of cache.values()) m.surface.visible = false;
    for (const d of bodies) {
      if (!cache.has(d.id)) cache.set(d.id, newSystem(d));
      const { surface, belt, u } = cache.get(d.id);
      surface.visible = true;
      // Reuse the moon mesh for planets small enough to hide subpixel edge differences.
      surface.geometry = d.moon || d.r * pixelRatio < 64 ? smallSphere : sphere;
      if (u.materialID.value !== d.i) {
        u.albedo.value = textures[d.i];
        u.materialID.value = d.i;
        u.tint.value.setStyle(d.color).convertLinearToSRGB();
      }
      surface.position.copy(d.position);
      surface.quaternion.copy(d.rotation);
      surface.scale.setScalar(d.radius);
      u.lightDir.value.copy(d.light);
      u.localSun.value.copy(d.light).applyQuaternion(d.orientation.clone().invert());
      u.bands.value = d.rings;
      u.opacity.value = d.opacity;
      u.activity.value = d.glow || 0;
      const fade = d.opacity < 0.995;
      if (surface.material.transparent !== fade) {
        surface.material.transparent = fade;
        surface.material.needsUpdate = true;
      }
      belt.visible = d.rings > 0;
    }
    for (const [id, m] of cache)
      if (!m.surface.visible && !bodies.some((d) => d.id === id)) {
        universe.remove(m.surface);
        m.surface.material.dispose();
        m.belt.material.dispose();
        cache.delete(id);
      }
    renderer.render(universe, camera);
  };
}
