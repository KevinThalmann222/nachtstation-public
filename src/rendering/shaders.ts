export const fullscreen = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const depthTools = /* glsl */ `
uniform sampler2D sceneDepth;
uniform mat4 invProjection, cameraWorld, projection;
uniform vec2 pixel;
vec3 viewPosition(vec2 uv) {
  float z = texture2D(sceneDepth, uv).r;
  vec4 p = invProjection * vec4(uv*2.0-1.0, z*2.0-1.0, 1.0);
  return p.xyz / p.w;
}
vec2 projectUV(vec3 p) {
  vec4 q = projection * vec4(p,1.0);
  return q.xy / q.w * .5 + .5;
}
bool inScreen(vec2 uv) {
  return all(greaterThan(uv,vec2(.001))) && all(lessThan(uv,vec2(.999)));
}
float noise(vec2 p) {
  vec3 q = fract(vec3(p.xyx)*.1031);
  q += dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
`;

export const atmosphere = /* glsl */ `
varying vec2 vUv;
uniform sampler2D sceneColor;
uniform vec4 lamps[5];
uniform vec3 lampColors[5], eye, torchPosition, torchDirection;
uniform float torch, torchAperture, time;
#ifdef SHADOWED_TORCH
  uniform highp sampler2DShadow torchShadow;
  uniform mat4 torchMatrix;
#endif
uniform int aoSamples, reflectionSteps, volumeSteps;
${depthTools}

vec3 geometricNormal(vec3 p) {
  vec3 r = viewPosition(vUv+vec2(pixel.x,0)) - p;
  vec3 l = p - viewPosition(vUv-vec2(pixel.x,0));
  vec3 t = viewPosition(vUv+vec2(0,pixel.y)) - p;
  vec3 b = p - viewPosition(vUv-vec2(0,pixel.y));
  vec3 dx = abs(r.z)<abs(l.z) && length(r)>.00001 ? r : l;
  vec3 dy = abs(t.z)<abs(b.z) && length(t)>.00001 ? t : b;
  vec3 normal = cross(dx,dy);
  return length(normal)>.00000001 ? normalize(normal) : vec3(0,0,1);
}

float ambientVisibility(vec3 p, vec3 n) {
  float occlusion = 0.0;
  float angle = noise(gl_FragCoord.xy) * 6.2831853;
  float screenScale = .32 / max(.8, -p.z);
  for (int i=0; i<10; i++) {
    if (i>=aoSamples) break;
    float r = sqrt((float(i)+.5)/float(aoSamples));
    angle += 2.399963;
    vec2 aspect = vec2(pixel.x/pixel.y,1.);
    vec3 delta = viewPosition(vUv+vec2(cos(angle),sin(angle))*r*screenScale*aspect)-p;
    float d = length(delta);
    occlusion += max(0., dot(n,delta)/max(d,.001)-.14) * (1.-smoothstep(.06,.68,d));
  }
  return 1.0 - clamp(occlusion*2.05/float(aoSamples),0.,.39);
}

vec3 reflection(vec3 p, vec3 n, float rough) {
  vec3 direction = reflect(normalize(p),n);
  vec3 start = p + n*.025;
  float last = .055;
  for (int i=1;i<=26;i++) {
    if (i>reflectionSteps) break;
    float u = float(i)/float(reflectionSteps);
    float rayDistance = .055 + u*u*11.0;
    vec3 q = start + direction*rayDistance;
    if (q.z > -.075) break;
    vec2 hit = projectUV(q);
    if (!inScreen(hit)) break;
    float d = viewPosition(hit).z - q.z;
    if (d>=0.0) {
      if (d>.22+rayDistance*.029) return vec3(0);
      float low = last, high = rayDistance;
      for (int j=0;j<4;j++) {
        float mid = (low+high)*.5;
        vec3 probe = start + direction*mid;
        hit = projectUV(probe);
        if (viewPosition(hit).z > probe.z) high = mid;
        else low = mid;
      }
      float fade = smoothstep(.015,.16,min(min(hit.x,hit.y),min(1.-hit.x,1.-hit.y)));
      float fresnel = .0204 + .9796*pow(1.-clamp(dot(n,-normalize(p)),0.,1.),5.);
      vec2 spread = pixel*(1.0+rough*5.0);
      vec3 color = texture2D(sceneColor,hit).rgb*.50;
      color += (texture2D(sceneColor,hit+spread).rgb + texture2D(sceneColor,hit-spread).rgb)*.25;
      return min(color,vec3(3.0))*fade*fresnel*(1.-u*.7)*(.48-.29*rough);
    }
    last = rayDistance;
  }
  return vec3(0);
}

vec4 integrateVolume(vec3 direction, float rayLength) {
  vec3 scattering = vec3(0);
  float transmittance = 1.;
  float distanceLimit = max(.06,min(rayLength,29.));
  float jitter = noise(gl_FragCoord.xy);
  float previous = .06;
  for (int i=0;i<30;i++) {
    if (i>=volumeSteps) break;
    float k = float(i+1)/float(volumeSteps);
    float segmentEnd = mix(.06,distanceLimit,k*k);
    float width = segmentEnd-previous;
    vec3 p = eye + direction * (previous + mix(.22,.78,jitter)*width);
    previous = segmentEnd;
    float density = .023 + .025*exp(-p.y*1.35);
    density *= .76 + .16*sin(p.z*1.1 + p.x*5.3 + time*.12) +
                     .09*sin(p.z*3.1-p.y*8.6+time*.17);
    vec3 radiance = vec3(0);
    for (int j=0;j<5;j++) {
      vec3 offset = p-lamps[j].xyz;
      float distanceSquared = dot(offset,offset);
      float cone = smoothstep(.21,.76,-offset.y*inversesqrt(max(distanceSquared,.03)));
      radiance += lampColors[j] * lamps[j].w * cone * .037/(.47+distanceSquared);
    }
    radiance *= float(abs(p.x) < 1.67 && p.z > -28.);
    vec3 beam = p - torchPosition;
    float d = length(beam);
    float alignment = dot(beam/max(d,.01),torchDirection);
    float beamMask = smoothstep(torchAperture,.997,alignment)*smoothstep(.06,.32,d);
    if (torch > 0. && beamMask > .001) {
      float visibility = 1.0;
      #ifdef SHADOWED_TORCH
        vec4 shadowCoord = torchMatrix*vec4(p,1.);
        vec3 shadow = shadowCoord.xyz/shadowCoord.w;
        if (shadowCoord.w > 0. && inScreen(shadow.xy) && shadow.z > 0. && shadow.z < 1.) {
          visibility = texture(torchShadow,vec3(shadow.xy,shadow.z-.0004));
        }
      #endif
      float forwardScatter = .31 + .60*pow(max(0.,dot(direction,torchDirection)),6.);
      radiance += vec3(1.,.88,.73)*visibility*beamMask*forwardScatter*.62/(.68+d*d*.58);
    }
    float extinction = exp(-density*width);
    scattering += radiance * (1.-extinction)*transmittance;
    transmittance *= extinction;
  }
  return vec4(scattering,transmittance);
}

void main() {
  vec3 p = viewPosition(vUv);
  vec3 viewRay = normalize(p);
  vec3 worldRay = mat3(cameraWorld)*viewRay;
  vec3 worldPos = (cameraWorld * vec4(p,1.)).xyz;
  vec4 fog = volumeSteps > 0 ? integrateVolume(worldRay,length(p)) : vec4(0,0,0,1);
  if (aoSamples > 0 && p.z > -34.) {
    vec3 n = geometricNormal(p);
    fog.a *= ambientVisibility(p,n);
    float up = (mat3(cameraWorld)*n).y;
    if (reflectionSteps > 0 && abs(worldPos.y)<.045 && up>.85) {
      float rough = .42 + .20*sin(worldPos.z*1.31+sin(worldPos.x*3.1));
      fog.rgb += reflection(p,n,rough) * fog.a;
    }
  }
  gl_FragColor = fog;
}
`;

export const temporal = /* glsl */ `
varying vec2 vUv;
uniform sampler2D sceneColor, effects, history;
uniform mat4 previousVP;
uniform vec2 effectPixel;
uniform float historyWeight;
uniform bool hdr;
${depthTools}

vec3 current(vec2 uv, float depth) {
  vec2 cell = uv/effectPixel - .5;
  vec2 f = fract(cell), origin = (floor(cell)+.5)*effectPixel;
  vec4 medium = vec4(0);
  float divisor = 0.;
  for (int i=0;i<4;i++) {
    vec2 offset = vec2(float(i%2),float(i/2));
    vec2 sampleUv = origin+offset*effectPixel;
    vec2 weightUV = mix(1.-f,f,offset);
    float sampleDepth = -viewPosition(sampleUv).z;
    float weight = weightUV.x*weightUV.y*exp(-abs(sampleDepth-depth)*3.0/max(1.,depth*.16));
    medium += texture2D(effects,sampleUv)*weight;
    divisor += weight;
  }
  if (divisor > .001) medium /= divisor;
  else medium = vec4(0,0,0,1);
  return texture2D(sceneColor,uv).rgb*medium.a+medium.rgb;
}
void main() {
  vec3 p = viewPosition(vUv);
  vec3 color = current(vUv,-p.z);
  if (historyWeight > 0.) {
    vec4 oldNDC = previousVP * cameraWorld * vec4(p,1.);
    vec2 oldUv = oldNDC.xy/oldNDC.w*.5+.5;
    if (oldNDC.w > 0. && inScreen(oldUv)) {
      vec4 earlier = texture2D(history,oldUv);
      if (abs(earlier.a-oldNDC.w) < max(.038,oldNDC.w*.013)) {
        vec3 source = texture2D(sceneColor,vUv).rgb;
        vec3 low = source, high = source;
        for (int i=0;i<4;i++) {
          vec2 offset = i<2 ? vec2(pixel.x,0) : vec2(0,pixel.y);
          vec3 adjacent = texture2D(sceneColor,vUv+offset*(i%2==0?1.:-1.)).rgb;
          low = min(low,adjacent);
          high = max(high,adjacent);
        }
        float moved = length((oldUv-vUv)/pixel);
        vec3 bounded = clamp(earlier.rgb,color+low-source-.016,color+high-source+.016);
        color = mix(color,bounded,historyWeight*exp(-moved*.041));
      }
    }
  }
  gl_FragColor = vec4(color, hdr ? -p.z : 1.);
}
`;

export const bloom = /* glsl */ `
varying vec2 vUv;
uniform sampler2D image;
uniform vec2 stepSize, sourcePixel;
uniform float threshold;
vec3 filtered(vec2 uv) {
  vec3 c = texture2D(image,uv).rgb;
  if (threshold <= 0.) return c;
  vec2 d = sourcePixel*.61;
  c = (c*2.+texture2D(image,uv+d).rgb+texture2D(image,uv-d).rgb+
    texture2D(image,uv+vec2(d.x,-d.y)).rgb+texture2D(image,uv+vec2(-d.x,d.y)).rgb)/6.;
  float l = dot(c,vec3(.2126,.7152,.0722));
  float knee = smoothstep(threshold*.54,threshold*1.7,l);
  return c*knee;
}
void main() {
  vec3 c = filtered(vUv)*.227027;
  c += (filtered(vUv+stepSize*1.3846)+filtered(vUv-stepSize*1.3846))*.316216;
  c += (filtered(vUv+stepSize*3.2308)+filtered(vUv-stepSize*3.2308))*.070270;
  gl_FragColor = vec4(c,1);
}
`;

export const output = /* glsl */ `
varying vec2 vUv;
uniform sampler2D image, glow;
uniform mat4 previousUnjitteredVP, currentUnjitteredVP;
uniform float bloomAmount, shutter, frame, dof, hdr;
uniform int motionSamples;
uniform bool spatialAA;
${depthTools}
void main() {
  vec3 p = viewPosition(vUv);
  vec4 world = cameraWorld * vec4(p,1.);
  vec4 now = currentUnjitteredVP * world;
  vec4 earlier = previousUnjitteredVP * world;
  vec2 velocity = earlier.w > .02 ? (earlier.xy/earlier.w-now.xy/now.w)*(.5*shutter) : vec2(0);
  vec2 aspect = vec2(pixel.y/pixel.x,1.);
  float travel = length(velocity * aspect);
  velocity *= min(1.0, .076/max(travel,.00001));
  vec3 color = texture2D(image,vUv).rgb;
  vec3 glare = texture2D(glow,vUv).rgb;
  vec2 depthSlope = vec2(dFdx(p.z)/max(dFdx(vUv.x),.000001),dFdy(p.z)/max(dFdy(vUv.y),.000001));
  if (spatialAA) {
    vec3 n = texture2D(image,vUv+vec2(0,pixel.y)).rgb;
    vec3 s = texture2D(image,vUv-vec2(0,pixel.y)).rgb;
    vec3 e = texture2D(image,vUv+vec2(pixel.x,0)).rgb;
    vec3 w = texture2D(image,vUv-vec2(pixel.x,0)).rgb;
    vec3 weights = vec3(.2126,.7152,.0722);
    float contrastX = abs(dot(e-w,weights));
    float contrastY = abs(dot(n-s,weights));
    vec3 adjacent = contrastX > contrastY ? (n+s)*.5 : (e+w)*.5;
    color = mix(color,adjacent,.36*smoothstep(.035,.16,max(contrastX,contrastY)));
  }
  if (travel > max(.00065,pixel.y*.65)) {
    vec3 integral = color * .85;
    vec3 integratedGlare = glare * .85;
    float weights = .85;
    float depthTolerance = .075 + .06*abs(p.z);
    for (int i=0;i<11;i++) {
      if (i>=motionSamples) break;
      float t = (float(i)+.5)/float(motionSamples)-.5;
      vec2 offset = velocity*t;
      vec2 sampleUv = vUv+offset;
      if (!inScreen(sampleUv)) continue;
      float expected = p.z + clamp(dot(depthSlope,offset),-depthTolerance,depthTolerance);
      float delta = abs(viewPosition(sampleUv).z - expected);
      float weight = (1.-.66*abs(t))*(1.-smoothstep(depthTolerance,depthTolerance*4.,delta));
      integral += texture2D(image,sampleUv).rgb*weight;
      integratedGlare += texture2D(glow,sampleUv).rgb*weight;
      weights += weight;
    }
    color = integral / weights;
    glare = integratedGlare / weights;
  }
  // Focus the presentation on the centre of the ward. Gameplay stays readable.
  float circle = dof*(1.-smoothstep(.8,2.4,-p.z));
  if (circle > .01) {
    vec2 d = pixel * circle * 2.5;
    color = mix(color,(texture2D(image,vUv+d).rgb+texture2D(image,vUv-d).rgb+
      texture2D(image,vUv+vec2(-d.x,d.y)).rgb+texture2D(image,vUv+vec2(d.x,-d.y)).rgb)*.25,circle*.65);
  }
  color += glare*bloomAmount;
  const float exposure = .76;
  vec2 lens = (vUv-.5)*vec2(1.0,.91);
  float radius = dot(lens,lens);
  vec2 fringe = lens * radius * pixel * 1.7 * hdr;
  color.r += (texture2D(image,vUv+fringe).r-texture2D(image,vUv).r)*.35;
  color.b += (texture2D(image,vUv-fringe).b-texture2D(image,vUv).b)*.35;
  color *= exposure*(1.0-.52*smoothstep(.15,.55,radius));
  float lum = dot(color,vec3(.2126,.7152,.0722));
  color = mix(vec3(lum),color,.93);
  color = mix(color*vec3(.93,1.035,1.04),color*vec3(1.02,1.0,.96),smoothstep(.04,.75,lum));
  gl_FragColor = vec4(color,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb = clamp(gl_FragColor.rgb +
    (noise(gl_FragCoord.xy+vec2(frame*9.13,frame*2.61))-.5)*.021*
    smoothstep(.025,.16,lum)*(1.-smoothstep(.4,1.4,lum)),0.,1.);
}
`;
