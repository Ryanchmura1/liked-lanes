"""Build a track module in Blender (x right, y forward = distance along the track, z up), bake its light with Cycles, export glb + exr light map."""
import bpy,bmesh,math,random,numpy as np,os,sys,time
from mathutils import Vector,Matrix,noise
OUT='/home/user/tt/r2/bake/'
MATS={}
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True);MATS.clear();s=bpy.context.scene;s.render.engine='CYCLES';s.cycles.device='CPU';s.cycles.max_bounces=5;s.cycles.diffuse_bounces=4;s.cycles.sample_clamp_indirect=6
    w=bpy.data.worlds.new('w');s.world=w;w.use_nodes=True;return s
def world(c,k):
    b=[n for n in bpy.context.scene.world.node_tree.nodes if n.type=='BACKGROUND']
    b=b[0] if b else bpy.context.scene.world.node_tree.nodes.new('ShaderNodeBackground')
    o=[n for n in bpy.context.scene.world.node_tree.nodes if n.type=='OUTPUT_WORLD'];o=o[0] if o else bpy.context.scene.world.node_tree.nodes.new('ShaderNodeOutputWorld')
    bpy.context.scene.world.node_tree.links.new(b.outputs[0],o.inputs[0]);b.inputs[0].default_value=(*c,1);b.inputs[1].default_value=k
def mat(n,c=(.5,.5,.5),emit=None,k=0):
    if n in MATS:return MATS[n]
    m=bpy.data.materials.new(n);m.use_nodes=True;nt=m.node_tree;nt.nodes.clear();o=nt.nodes.new('ShaderNodeOutputMaterial')
    if emit:s=nt.nodes.new('ShaderNodeEmission');s.inputs[0].default_value=(*emit,1);s.inputs[1].default_value=k
    else:s=nt.nodes.new('ShaderNodeBsdfDiffuse');s.inputs[0].default_value=(*c,1)
    nt.links.new(s.outputs[0],o.inputs[0]);MATS[n]=m;return m
def obj(bm,m,smooth=False,ang=None,name='o'):
    me=bpy.data.meshes.new(name);bm.to_mesh(me);bm.free();o=bpy.data.objects.new(name,me);bpy.context.collection.objects.link(o);me.materials.append(MATS[m])
    if smooth:me.shade_smooth()
    if ang:
        me.shade_smooth()
        try:me.set_sharp_from_angle(angle=math.radians(ang))
        except Exception as e:print('sharp',e)
    return o
def xf(o,loc=(0,0,0),rot=(0,0,0),sc=(1,1,1)):
    from mathutils import Euler
    o.data.transform(Matrix.LocRotScale(Vector(loc),Euler(rot),Vector(sc)));return o
def box(m,x,y,z,w,d,h,bev=.05,rot=(0,0,0),seg=2):
    b=bmesh.new();bmesh.ops.create_cube(b,size=1);bmesh.ops.scale(b,vec=(w,d,h),verts=b.verts)
    if bev:bmesh.ops.bevel(b,geom=b.edges[:],offset=min(bev,.45*min(w,d,h)),segments=seg,affect='EDGES',profile=.5)
    return xf(obj(b,m,ang=40),(x,y,z),rot)
def cyl(m,x,y,z,r,h,r2=None,n=32,rot=(0,0,0),cap=True):
    b=bmesh.new();bmesh.ops.create_cone(b,cap_ends=cap,segments=n,radius1=r,radius2=r if r2 is None else r2,depth=h);return xf(obj(b,m,ang=40),(x,y,z),rot)
def torus(m,x,y,z,R,r,rot=(0,0,0),sc=(1,1,1),n=20,k=8):
    b=bmesh.new();V=[[b.verts.new(((R+r*math.cos(j*2*math.pi/k))*math.cos(i*2*math.pi/n),(R+r*math.cos(j*2*math.pi/k))*math.sin(i*2*math.pi/n),r*math.sin(j*2*math.pi/k))) for j in range(k)] for i in range(n)]
    for i in range(n):
        for j in range(k):b.faces.new((V[i][j],V[(i+1)%n][j],V[(i+1)%n][(j+1)%k],V[i][(j+1)%k]))
    return xf(obj(b,m,smooth=True),(x,y,z),rot,sc)
def sweep(m,prof,path,closed=False,ang=35,cap=True):
    """prof: (a,b) points; path: list of (pos,axisA,axisB)"""
    b=bmesh.new();R=[[b.verts.new(Vector(p)+Vector(A)*u+Vector(B)*v) for u,v in prof] for p,A,B in path];n=len(prof)
    for i in range(len(R)-(0 if closed else 1)):
        for j in range(n):b.faces.new((R[i][j],R[(i+1)%len(R)][j],R[(i+1)%len(R)][(j+1)%n],R[i][(j+1)%n]))
    if cap and not closed:b.faces.new(R[0][::-1]);b.faces.new(R[-1])
    bmesh.ops.recalc_face_normals(b,faces=b.faces);return obj(b,m,ang=ang)
def grid(m,x0,x1,y0,y1,nx,ny,f,ang=None):
    b=bmesh.new();V=[[b.verts.new(f(x0+(x1-x0)*i/nx,y0+(y1-y0)*j/ny)) for j in range(ny+1)] for i in range(nx+1)]
    for i in range(nx):
        for j in range(ny):b.faces.new((V[i][j],V[i+1][j],V[i+1][j+1],V[i][j+1]))
    if (x1-x0)*(y1-y0)<0:bmesh.ops.reverse_faces(b,faces=b.faces)
    return obj(b,m,smooth=ang is None,ang=ang)
def poly(m,pts,d,bev=.04,plane='xz'):
    """extrude a 2D outline by d along y"""
    b=bmesh.new();f=b.faces.new([b.verts.new((p[0],0,p[1])) for p in pts]);r=bmesh.ops.extrude_face_region(b,geom=[f]);bmesh.ops.translate(b,vec=(0,d,0),verts=[v for v in r['geom'] if isinstance(v,bmesh.types.BMVert)]);bmesh.ops.recalc_face_normals(b,faces=b.faces)
    if bev:bmesh.ops.bevel(b,geom=[e for e in b.edges if e.calc_face_angle(0)>.5],offset=bev,segments=2,affect='EDGES',clamp_overlap=True)
    return obj(b,m,ang=40)
def sdf(m,f,lo,hi,res,dec=1.,smooth=True):
    from skimage.measure import marching_cubes
    lo,hi=np.array(lo,float),np.array(hi,float);n=np.ceil((hi-lo)/res).astype(int)+1;g=np.stack(np.meshgrid(*[lo[i]+np.arange(n[i])*res for i in range(3)],indexing='ij'),-1);v,fa,_,_=marching_cubes(f(g).astype(np.float32),0,spacing=(res,)*3);v+=lo
    me=bpy.data.meshes.new('sdf');me.from_pydata(v.tolist(),[],fa[:,::-1].tolist());o=bpy.data.objects.new('sdf',me);bpy.context.collection.objects.link(o);me.materials.append(MATS[m]);b=bmesh.new();b.from_mesh(me);bmesh.ops.recalc_face_normals(b,faces=b.faces);b.to_mesh(me);b.free()
    if dec<1:
        d=o.modifiers.new('d','DECIMATE');d.ratio=dec;bpy.context.view_layer.objects.active=o;o.select_set(True);bpy.ops.object.modifier_apply(modifier='d');o.select_set(False)
    me.shade_smooth();return o
smin=lambda a,b,k:np.minimum(a,b)-np.maximum(k-np.abs(a-b),0)**2/k*.25
smax=lambda a,b,k:-smin(-a,-b,k)
def ell(p,c,r):
    q=(p-np.array(c))/np.array(r);k0=np.linalg.norm(q,axis=-1);k1=np.linalg.norm(q/np.array(r),axis=-1)+1e-9;return k0*(k0-1)/k1
def cap3(p,a,b,ra,rb,*_):
    a,b=np.array(a,float),np.array(b,float);h=np.clip(((p-a)@(b-a))/((b-a)@(b-a)),0,1);return np.linalg.norm(p-a-h[...,None]*(b-a),axis=-1)-(ra+(rb-ra)*h)
def nz(x,y,z,s=1,o=4):return noise.fractal(Vector((x*s,y*s,z*s)),1.,2.,o)
def copy(o,loc=(0,0,0),rot=(0,0,0),sc=(1,1,1)):
    n=o.copy();n.data=o.data.copy();bpy.context.collection.objects.link(n);xf(n,loc,rot,sc)
    if sc[0]*sc[1]*sc[2]<0:n.data.flip_normals()
    return n
def light(kind,loc,e,c,size=1,rot=(0,0,0)):
    l=bpy.data.lights.new('l',kind);l.energy=e;l.color=c
    if kind=='SUN':l.angle=size
    elif kind=='AREA':l.size=size
    else:l.shadow_soft_size=size
    o=bpy.data.objects.new('l',l);o.location=loc;o.rotation_euler=rot;bpy.context.collection.objects.link(o);return o
def finish(name,length=None,size=1024,spp=200,uvs={},default=.12,neigh=1,cast_only=(),view=None):
    t=time.time();sc=bpy.context.scene;O=[o for o in sc.objects if o.type=='MESH' and not o.get('ghost')]
    bpy.ops.object.select_all(action='DESELECT')
    for o in O:o.select_set(True)
    bpy.context.view_layer.objects.active=O[0];bpy.ops.object.join();o=bpy.context.view_layer.objects.active;o.name=name;me=o.data
    for l in list(me.uv_layers):me.uv_layers.remove(l)
    me.uv_layers.new(name='d');me.uv_layers.new(name='l')
    # detail uv: box projection in world units
    names=[m.name for m in me.materials];co=np.empty(len(me.vertices)*3);me.vertices.foreach_get('co',co);co=co.reshape(-1,3);d=me.uv_layers['d'].data;uv=np.empty((len(me.loops),2))
    for p in me.polygons:
        k=uvs.get(names[p.material_index].split('.')[0],default);n=p.normal;a=max(range(3),key=lambda i:abs(n[i]))
        for li in p.loop_indices:
            c=co[me.loops[li].vertex_index];uv[li]=((c[1],c[2]) if a==0 else (c[0],c[2]) if a==1 else (c[0],c[1]));uv[li]*=k
    d.foreach_set('uv',uv.ravel())
    me.uv_layers.active=me.uv_layers['l'];me.uv_layers['l'].active_render=True;bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.uv.smart_project(angle_limit=math.radians(60),island_margin=.0015,area_weight=0,scale_to_bounds=False);bpy.ops.object.mode_set(mode='OBJECT')
    print(name,'verts',len(me.vertices),'uv %.0fs'%(time.time()-t),flush=True)
    if length:
        for i in range(-neigh,neigh+1):
            if i:n=bpy.data.objects.new('n',me);n.location=(0,length*i,0);n['ghost']=1;sc.collection.objects.link(n)
    img=bpy.data.images.new('bk',size,size,float_buffer=True,alpha=False);img.colorspace_settings.name='Non-Color'
    for m in me.materials:
        nd=m.node_tree.nodes.new('ShaderNodeTexImage');nd.image=img;m.node_tree.nodes.active=nd
        for q in m.node_tree.nodes:q.select=q==nd
    bpy.ops.object.select_all(action='DESELECT');o.select_set(True);bpy.context.view_layer.objects.active=o;sc.cycles.samples=spp;sc.render.bake.margin=6
    bpy.ops.object.bake(type='DIFFUSE',pass_filter={'DIRECT','INDIRECT'},margin=6,use_clear=True)
    a=np.empty(size*size*4,np.float32);img.pixels.foreach_get(a);a=a.reshape(size,size,4);print(name,'baked %.0fs mean %.3f max %.1f'%(time.time()-t,a[...,:3].mean(),a[...,:3].max()),flush=True)
    # gentle denoise: median of a 3x3 window on outliers, then a small edge-aware blur
    from scipy import ndimage as nd
    b=np.minimum(a[...,:3],40);med=np.stack([nd.median_filter(b[...,i],3) for i in range(3)],-1);b=np.where(b>med*1.6+.02,med,b);w0=np.zeros(b.shape[:2])+1e-6;s=np.zeros_like(b);L=np.log(b.mean(-1)+.02)
    for dy in range(-2,3):
        for dx in range(-2,3):
            q=np.roll(b,(dy,dx),(0,1));w=np.exp(-(dx*dx+dy*dy)/3-((np.roll(L,(dy,dx),(0,1))-L)/.35)**2);s+=q*w[...,None];w0+=w
    a[...,:3]=s/w0[...,None];a[...,3]=1;img.pixels.foreach_set(a.ravel());st=sc.render.image_settings;st.file_format='OPEN_EXR';st.color_depth='16';st.exr_codec='ZIP';img.filepath_raw=OUT+name+'.exr';img.file_format='OPEN_EXR'
    img.save()
    for q in list(sc.objects):
        if q.get('ghost'):bpy.data.objects.remove(q)
    bpy.ops.object.select_all(action='DESELECT');o.select_set(True);bpy.ops.export_scene.gltf(filepath=OUT+name+'.glb',use_selection=True,export_format='GLB',export_yup=True,export_materials='EXPORT',export_image_format='NONE',export_normals=True,export_texcoords=True)
    print(name,'done %.0fs'%(time.time()-t),os.path.getsize(OUT+name+'.glb')//1024,'KB',flush=True)
