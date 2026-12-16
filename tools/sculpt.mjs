// Rebuild the orbits in anatomical head space. The source scans contain
// painted eyes, welded glasses and, in places, the inside of the lenses.
// A short orthographic depth pass supplies the boundaries of the new mesh.
// All dimensions below are metres except landmarks on the 1254px plates.
const plates={
  // pupils (x1,x2,y), eye surface depth, half width, aperture above/below,
  // jaw breadth change, cheek projection, chin relief
  elon:   [528,744,528,.1660,.0155,.00465,.00335,.0018,.0010,.0014],
  mark:   [522,770,608,.1518,.0163,.00565,.00455,-.004,.0014,.0011],
  jensen: [532,758,590,.1780,.0154,.00435,.00335,-.002,.0021,.0013],
  sam:    [485,721,542,.1438,.0159,.00515,.00425,-.001,.0014,.0022],
  dario:  [509,752,646,.1715,.0159,.00430,.00390,-.002,.0009,.0010]
};
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const mix=(a,b,t)=>a+(b-a)*t;
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)};
const sq=x=>x*x;
const fall=(x,y)=>Math.exp(-sq(x)-sq(y));
const size=1254,scale=.38/size;
const plateX=x=>x/.38+.5,plateY=y=>.5+(.232-y)/.38;

function scan(x,index){
  const N=768, u=new Float32Array(x.length/3),v=u.slice(),z=u.slice();
  const map=new Float32Array(N*N).fill(-1);
  for(let i=0;i<u.length;i++){
    u[i]=plateX(x[3*i])*N;v[i]=plateY(x[3*i+1])*N;z[i]=x[3*i+2];
  }
  for(let t=0;t<index.length;t+=3){
    const a=index[t],b=index[t+1],c=index[t+2];
    if(Math.max(z[a],z[b],z[c])<.05||v[a]<216||v[a]>502)continue;
    const dx=u[b]-u[a],dy=v[b]-v[a],ex=u[c]-u[a],ey=v[c]-v[a];
    const det=1/(dx*ey-dy*ex);
    if(!Number.isFinite(det))continue;
    const left=Math.ceil(Math.min(u[a],u[b],u[c])),right=Math.floor(Math.max(u[a],u[b],u[c]));
    const top=Math.ceil(Math.min(v[a],v[b],v[c])),bottom=Math.floor(Math.max(v[a],v[b],v[c]));
    for(let j=top;j<=bottom;j++)for(let k=left;k<=right;k++){
      const p=k-u[a],q=j-v[a],r=(p*ey-q*ex)*det,s=(q*dx-p*dy)*det;
      if(Math.min(r,s,1-r-s)<-1e-6)continue;
      const h=(1-r-s)*z[a]+r*z[b]+s*z[c];
      map[j*N+k]=Math.max(map[j*N+k],h);
    }
  }
  return (a,b)=>{
    const i=plateX(a)*N,j=plateY(b)*N;
    let sum=0,wt=0;
    // Smooth submillimetre scan noise but keep the crease at the nasal root.
    for(let q=Math.round(j)-2;q<=Math.round(j)+2;q++)for(let p=Math.round(i)-2;p<=Math.round(i)+2;p++){
      const h=map[q*N+p];
      if(h<.035)continue;
      const w=1/(1+sq(sq(p-i)+sq(q-j)));
      sum+=w*h;wt+=w;
    }
    return sum/Math.max(1e-8,wt);
  };
}

export function resculpt(name,inv,x,n,original){
  const [left,right,eyeY,z0,half,high,low,jaw,cheek,chin]=plates[name];
  const centre=((left+right)*.5-size*.5)*scale;
  const line=.232+(size*.5-eyeY)*scale;
  const eyeX=(right-left)*.5*scale;
  const glasses=name==='jensen'||name==='dario';
  const extent=name==='sam'?.075:name==='mark'?.077:.082;
  const border=glasses?.041:.032;
  const length=x.length/3;
  const uv=new Float32Array(length*2),mixing=new Float32Array(length);
  for(let i=0;i<x.length;i+=3){
    for(const a of [x,n]){
      const X=a[i],Y=a[i+1],Z=a[i+2];
      for(let k=0;k<3;k++)a[i+k]=X*inv[k]+Y*inv[4+k]+Z*inv[8+k]+(a===x?inv[12+k]:0);
      if(a===n){const d=Math.hypot(n[i],n[i+1],n[i+2])||1;for(let k=0;k<3;k++)n[i+k]/=d;}
    }
  }
  const sample=scan(x,original);
  // Match bone landmarks while retaining the sides and nape of the scan.
  function shape(dx,dy,z){
    const a=Math.abs(dx),f=smooth(.056,.132,z);
    const jawLine=fall((a-.054)/.035,(dy+.085)/.039);
    const cheeks=fall((a-.05)/.021,(dy+.039)/.023);
    const lip=fall(dx/.024,(dy+.077)/.012);
    const ch=fall(dx/.032,(dy+.111)/.025);
    // Sam has a softer, broader lower face and a slight fold beneath each
    // eye. Keep displacements gradual so the scanned profile stays intact.
    const sam=name==='sam';
    const underEye=fall((a-eyeX)/.018,(dy+.017)/.007);
    const nasolabial=fall((a-(.027+Math.max(0,-dy-.045)*.30))/.006,(dy+.060)/.027);
    return [dx+centre+Math.sign(dx)*jaw*jawLine*f,line+dy-.001*ch*f,
            z+f*(cheek*cheeks+chin*ch+.0009*lip+(sam?-.00065*underEye-.00055*nasolabial:0))];
  }
  const hide=new Uint8Array(length);
  for(let i=0;i<length;i++){
    const X=x[i*3],Y=x[i*3+1],Z=x[i*3+2],dx=X-centre,dy=Y-line,a=Math.abs(dx);
    uv[i*2]=plateX(X);uv[i*2+1]=plateY(Y);
    // The new photographic albedo feathers into the full UV unwrap at the
    // temples, under the chin and at the hairline. Keep the back intact.
    mixing[i]=smooth(.068,.133,Z)*smooth(.098,.071,a)*smooth(.076,.128,Y)*smooth(.384,.336,Y);
    if(Z>z0-.090&&a<extent-.004&&Math.abs(dy)<border-.004)hide[i]=1;
    if(glasses&&Math.abs(dy)<.024&&a>=extent-.006&&Z>z0-.029)hide[i]=1;
    x.set(shape(dx,dy,Z),3*i);
  }
  let count=0;
  for(let i=0;i<original.length;i+=3){
    const a=original[i],b=original[i+1],c=original[i+2];
    if(hide[a]&&hide[b]&&hide[c])continue;
    original[count++]=a;original[count++]=b;original[count++]=c;
  }
  // Build a continuous strip from the nose bridge to each temple. The
  // lid loops share the orbital rim, with a separate convex cornea below.
  // Parametric mapping lets the upper lid sweep down over a real eyeball.
  const verts=[],tri=[[],[],[]];
  function patch(w,h,point,reverse){
    const base=verts.length,stride=w+1;
    for(let j=0;j<=h;j++)for(let i=0;i<=w;i++)verts.push(point(i/w,j/h));
    for(let j=0;j<=h;j++)for(let i=0;i<=w;i++){
      const k=base+stride*j+i;
      const p=verts[k];
      const u=verts[i<w?k+1:k],v=verts[i?k-1:k],r=verts[j<h?k+stride:k],s=verts[j?k-stride:k];
      const a=u[0]-v[0],b=u[1]-v[1],c=u[2]-v[2],d=r[0]-s[0],e=r[1]-s[1],f=r[2]-s[2];
      let x=b*f-c*e,y=c*d-a*f,z=a*e-b*d;
      if(p[7]>0){
        // At the join, shade the slope of the common surface rather than
        // that of the submillimetre overlap skirt. Keep it invisible at
        // grazing angles even as the head turns under the moon.
        const X=(p[3]-.5)*.38,Y=.232+(.5-p[4])*.38;
        const edge=Math.min(extent-Math.abs(X-centre),border-Math.abs(Y-line));
        if(edge<.005){
          const d=.0013;
          const nx=sample(X-d,Y)-sample(X+d,Y),ny=sample(X,Y-d)-sample(X,Y+d);
          const f=(reverse?-1:1)*Math.hypot(x,y,z)/Math.hypot(nx,ny,2*d);
          const t=smooth(.005,.002,edge);
          x=mix(x,nx*f,t);y=mix(y,ny*f,t);z=mix(z,2*d*f,t);
        }
      }
      const mag=(reverse?-1:1)/(Math.hypot(x,y,z)||1);
      p.push(x*mag,y*mag,z*mag);
    }
    // Only the portrait needs the full contour of the eyelids. These meshes
    // share the detailed vertex buffer, avoiding a second copy of the skin.
    for(let level=0;level<3;level++){
      const step=level===2?6:level===1?2:1;
      for(let j=0;j<h;j+=step)for(let i=0;i<w;i+=step){
        const a=base+j*stride+i,b=a+Math.min(w-i,step),d=Math.min(h-j,step)*stride;
        tri[level].push(a,b,a+d,b,b+d,a+d);
      }
    }
  }
  // Interpolate a clean section through each spectacle frame. Each row is
  // a measured sagittal profile in mm (10 mm spacing across the face).
  const profiles=name==='jensen'?[
    [177,177,176,174,167,157,140,126,119,110],
    [183,183,184,182,175,164,146,131,121,104],
    [186,187,187,185,180,174,161,139,120,105],
    [185,183,182,181,178,174,164,148,122,101],
    [186,181,176,177,178,175,162,150,130,100],
    [193,182,178,179,179,173,158,147,132,105],
    [203,197,181,180,178,172,161,148,133,106],
    [212,208,191,179,176,171,164,153,136,106],
    [215,213,203,177,177,174,168,157,137,108]
  ]:[
    [180,179,178,176,171,164,153,141,120,90],
    [183,183,183,180,175,169,159,142,120,94],
    [185,185,185,182,180,175,166,150,118,93],
    [184,182,179,176,175,173,167,154,120,96],
    [185,178,168,169,171,166,162,153,126,96],
    [194,178,169,170,170,166,156,148,131,96],
    [202,192,173,171,170,164,157,149,134,97],
    [210,205,181,173,172,168,162,152,136,96],
    [214,209,194,171,174,173,167,155,133,92]
  ];
  function cubic(t,n,value){
    const i=Math.floor(t),u=t-i;
    const a=value(Math.max(0,i-1)),b=value(i),c=value(Math.min(n,i+1)),d=value(Math.min(n,i+2));
    return b+u*.5*(c-a+u*(2*a-5*b+4*c-d+u*(3*(b-c)+d-a)));
  }
  function depth(dx,dy){
    const ax=Math.abs(dx),ay=Math.abs(dy);
    const edge=Math.min(extent-ax,border-ay);
    let z=sample(centre+dx,line+dy);
    if(glasses){
      const clean=cubic(clamp(4-dy*100,0,8),8,j=>cubic(ax*100,9,k=>profiles[j][k]))*.001;
      const base=smooth(.039,.026,ay);
      const nose=smooth(.029,.012,ax)*smooth(.009,.024,-dy);
      z=mix(z,clean,smooth(.001,.006,edge)*base*(1-nose));
    }
    return z+.00044-.0011*smooth(.004,0,edge);
  }
  for(const side of [-1,1]){
    // Anatomically distinct inner and outer canthi. The aperture closes
    // along a shallow arc a little below the pupil centre.
    const height=(u,sign)=>{
      const span=Math.max(0,1-u*u);
      const tilt=-.0013*Math.min(1,Math.abs(u))+.00063*u;
      return tilt+sign*(sign>0?high*.939:low*.91)*span*(1-.11*u);
    };
    const eyeDepth=(u,y)=>z0+.00235+.0007*side-.00165*u-.0069*u*u-26*y*y;
    for(const sign of [-1,1]){
      patch(100,38,(t,v)=>{
        const ax=extent*t,u=(ax-eyeX)/half,dx=side*ax;
        const cap=clamp(u,-1,1);
        const rim=height(cap,sign);
        const dy=mix(rim,sign*border,v*(.43+.57*v));
        const away=Math.abs(dy-rim);
        const lid=smooth(1.54,.99,Math.abs(u))*smooth(.014,.0002,away);
        const close=(mix(height(cap,-1),height(cap,1),.17)-rim)*smooth(.019,.0004,away);
        const ridge=.00046*fall(away/.0014,0)-.00056*fall((away-.0039)/.0016,0);
        const target=eyeDepth(u,rim)+.00072+ridge+.0012*smooth(0,.009,away);
        const z=mix(depth(dx,dy),target,lid);
        const pos=shape(dx,dy,z);
        // Sample just outside the painted eye. New eyelid and lash material
        // replace the photographic iris and corneal catchlights completely.
        const extraY=sign*lid*(.00244+.00064*smooth(.7,1,Math.abs(u)));
        return [...pos,plateX(dx+centre),plateY(line+dy+extraY),close,
          .00086*(1-v)*smooth(1,.28,Math.abs(u)),sign>0?.062:.048,
          smooth(1,.712,Math.abs(u))*smooth(.017,.0009,away),Math.min(1,away*40)];
      },side*sign<0);
    }
    patch(44,14,(t,v)=>{
      const u=t*2-1,dx=side*(eyeX+u*half);
      const dy=mix(height(u,-1)-.0009,height(u,1)+.0009,v);
      return [...shape(dx,dy,eyeDepth(u,dy)),side*u*half*40,dy*40,0,0,-1,0,0];
    },side<0);
  }
  // Align the updated Sam portrait without moving the orbit geometry or gaze.
  if(name==='sam'){
    const remap=(u,v)=>[(622.5+(u*size-603)*225/236)/size,(v*size-13)/size];
    for(let i=0;i<uv.length;i+=2){const p=remap(uv[i],uv[i+1]);uv[i]=p[0];uv[i+1]=p[1];}
    for(const p of verts){
      // Cornea coordinates are procedural and must not use portrait UVs.
      if(p[7]>=0){const q=remap(p[3],p[4]);p[3]=q[0];p[4]=q[1];}
    }
  }
  return {centre,line,extent,border,uv,mixing,indices:original.subarray(0,count),verts,tri};
}
