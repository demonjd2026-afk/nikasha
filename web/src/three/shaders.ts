const NOISE = /* glsl */ `
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; mat2 m=mat2(1.6,1.2,-1.2,1.6); for(int i=0;i<4;i++){ s+=a*noise(p); p=m*p; a*=.5; } return s; }
`;

export const backdropVertex = /* glsl */ `
varying vec2 vUv;
void main(){ vUv=uv; gl_Position=vec4(position.xy,1.,1.); }
`;

/** Crushed velvet by night, marbled paper with gold veins by day. */
export const backdropFragment = /* glsl */ `
varying vec2 vUv;
uniform float uTime,uLight,uAlarm,uAspect,uCalm;
uniform vec2 uPointer;
${NOISE}
float folds(vec2 p,out vec2 q){
  q=vec2(fbm(p+vec2(0.,uTime*.02)),fbm(p+vec2(5.2,1.3)-uTime*.016));
  return fbm(p+2.6*q+vec2(1.7,9.2));
}
void main(){
  vec2 p=(vUv-.5)*vec2(uAspect,1.)*.92+uPointer*vec2(.05,-.05);
  vec2 q,q2; float e=.012;
  float h=folds(p,q);
  vec2 g=vec2(folds(p+vec2(e,0.),q2)-h,folds(p+vec2(0.,e),q2)-h)/e;
  vec3 n=normalize(vec3(-g*.95,1.));
  vec3 l=normalize(vec3(uPointer*vec2(uAspect*.75,.75)-p*.9,.75));
  float facing=max(dot(n,l),0.);
  // Velvet is brightest where its fibres are seen side on.
  float rim=pow(1.-n.z,1.2);
  vec2 s=vUv*vec2(uAspect,1.);
  float fibre=.5*noise(s*820.)+.5*noise(s*390.);
  vec3 night=mix(vec3(.001,.007,.006),vec3(.003,.034,.026),smoothstep(.15,.8,h));
  night+=mix(vec3(.010,.235,.165),vec3(.015,.140,.260),smoothstep(.35,.75,q.y))*pow(rim,1.3)*(.12+1.15*facing*facing)*(.55+.9*fibre);
  night+=vec3(.40,.30,.12)*pow(facing,12.)*.010;
  // Marbled paper
  float line=smoothstep(.13,.0,abs(sin((h*3.+q.x*1.4)*6.2831)));
  vec3 day=mix(vec3(.80,.90,.86),vec3(.95,.98,.965),smoothstep(.2,.75,h));
  day=mix(day,vec3(.36,.68,.58),smoothstep(.42,.75,q.y)*.42);
  day=mix(day,vec3(.80,.48,.07),line*.55*smoothstep(.40,.62,q.x));
  float edge=smoothstep(1.3,.2,length((vUv-.5)*vec2(1.5,1.25)));
  night*=mix(.35,1.,edge);
  vec3 c=mix(night,day,uLight);
  c=mix(c,mix(vec3(.002,.014,.011),vec3(.88,.94,.92),uLight),uCalm);
  float d=length((vUv-.5)*vec2(uAspect,1.));
  float ring=smoothstep(.10,0.,abs(d-uAlarm*1.7))*(1.-uAlarm)*step(.001,uAlarm);
  c=mix(c,vec3(.80,.03,.12),ring*.8);
  c+=(hash(vUv*913.+fract(uTime))-.5)*.006;
  gl_FragColor=vec4(max(c,0.),1.);
}
`;

/** Added to the stone's own material: streaks of real metal rubbed onto it. */
export const stoneCommon = /* glsl */ `
uniform float uGold,uFake;
varying vec3 vSpot;
${NOISE}
float gMetal; vec3 gTint;
float streak(vec2 p,float row,float len,float seed){
  float from=-3.05,to=mix(from,2.75,len);
  float y=(p.y-row-.025*sin(p.x*1.7+seed))/.30;
  float ends=smoothstep(from-.02,from+.35,p.x)*smoothstep(to+.01,to-.10,p.x)*step(.001,len);
  float g=.52*noise(vec2(p.x*2.2,p.y*90.)+seed)+.30*noise(p*vec2(16.,150.)+seed)+.30*noise(p*70.+seed);
  return smoothstep(.0,.30,(1.-pow(abs(y),4.))*ends*1.18-g);
}
`;

export const stoneTint = /* glsl */ `
{
  vec2 p=vec2(vSpot.x,-vSpot.z);
  float top=smoothstep(.10,.20,vSpot.y);
  float a=streak(p,.62,uGold,1.)*top, b=streak(p,-.55,uFake,7.)*top;
  diffuseColor.rgb=mix(vec3(.007,.010,.011),vec3(.030,.037,.040),fbm(p*1.6+fbm(p*2.7)*1.5));
  float wear=clamp((p.x+3.)/5.,0.,1.);
  vec3 dull=mix(vec3(.72,.46,.17),vec3(.24,.24,.28),smoothstep(.02,.42,wear));
  gTint=mix(vec3(1.,.55,.09),dull,step(a,b));
  gMetal=max(a,b);
  diffuseColor.rgb=mix(diffuseColor.rgb,gTint,gMetal);
}
`;
