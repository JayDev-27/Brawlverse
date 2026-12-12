"""Blender background build. Run from the project root with --python tools/forge_roster.py."""
import bpy, math, os
from mathutils import Vector
from math import pi, cos, sin

def material(label, rgb, metal, rough):
    m = bpy.data.materials.new("Regalia_" + label)
    m.use_nodes = True
    shader = m.node_tree.nodes.get('Principled BSDF')
    for key,val in [('Base Color',(*rgb,1)),('Metallic',metal),('Roughness',rough)]:
        shader.inputs[key].default_value = val
    return m

def mesh(bone, vertices, faces, slot, smooth=True):
    start = len(points)
    points.extend(vertices)
    weights.setdefault(bone,[]).extend(range(start,len(points)))
    for face in faces:
        polys.append(tuple(start+j for j in face))
        surfaces.append((slot,smooth))

def bands(bone, rows, slot, smooth=True, close=False):
    n = len(rows[0])
    faces = []
    for j in range(len(rows)-1):
        for i in range(n if close else n-1):
            a = j*n+i
            b = j*n+(i+1)%n
            faces.append((a,b,b+n,a+n))
    mesh(bone,sum(rows,[]),faces,slot,smooth)

def gem(bone, base, tip, radius, slot):
    d = (tip-base).normalized()
    u = d.orthogonal().normalized()
    v = d.cross(u)
    rows = [[base.lerp(tip,h) + r*radius*(cos(i*pi/3)*u+sin(i*pi/3)*v)
             for i in range(6)] for h,r in [(0,.65),(.24,1),(.68,.68),(1,.003)]]
    bands(bone,rows,slot,False,True)

def head(b):
    return arm.matrix_world @ arm.data.bones['mixamorig:'+b].head_local

def outfit(name):
    for s,side in [(-1,'Right'),(1,'Left')]:
        bone = side+'Arm'
        origin = head(bone)
        r = dict(kael=.16,nyx=.113,bramm=.228,zephra=.127)[name]
        def arc(t,radius,angle):
            return origin + Vector((s*t*r,-radius*r*cos(angle),radius*r*sin(angle)))
        if name == 'bramm':
            for j in range(7):
                a = .5+j*.34
                gem(bone,arc(.16,.66,a),arc(.65,1.49+.47*sin(j*1.23),a),.064,2 if j%3==1 else 0)
        else:
            for j in range(3):
                x = .91-.39*j
                rad = .80+.17*j
                rows=[]
                for dx,dr in [(-.48,.04),(-.25,.075),(-.09,.035),(-.055,.055),(0,.02),(.015,-.035),(-.05,-.06),(-.48,-.04)]:
                    rows.append([arc(x+dx+.16*sin(a),rad+dr,a) for a in [(-.22+k*(pi+.44)/24) for k in range(25)]])
                if s<0: rows=[row[::-1] for row in rows]
                bands(bone,rows[:3],0)
                bands(bone,rows[2:7],1)
                bands(bone,rows[6:],0)
                for a in [.10,.33,2.81,3.04]:
                    gem(bone,arc(x-.20,rad,a),arc(x-.20,rad+.16,a),r*.062,1)
            if name in ('nyx','zephra'):
                for j in range(4):
                    a=.85+j*.42
                    gem(bone,arc(.08,1,a),arc(.63+.09*j,1.37+.16*j,a)+Vector((0,.07,0)),.024,1 if j%2 else 2)
        # Raised cuffs and individually faceted inset stones.
        bone=side+'ForeArm'
        start=head(bone)
        end=head(side+'Hand')
        radius=r*(.75 if name=='bramm' else .59)
        for t in [.66,.85]:
            rows=[]
            for dx,scale in [(-.045,.87),(-.032,1),(.032,1),(.045,.87)]:
                rows.append([start.lerp(end,t+dx)+Vector((0,radius*scale*cos(a),s*radius*scale*sin(a))) for a in [i*pi/16 for i in range(32)]])
            bands(bone,rows,1,True,True)
        mid=start.lerp(end,.75)
        gem(bone,mid+Vector((0,0,radius*.64)),mid+Vector((0,0,radius*1.27)),radius*.31,2)
        if name in ('kael','nyx'):
            h=head('Head')
            for j in range(3):
                gem('Head',h+Vector((s*.082,-.022,.09-j*.023)),
                    h+Vector((s*(.139+.012*j),.085,.255-j*.054)),.023,1 if j!=1 else 2)

for name,alloy,gemstone in [
    ('kael',(.055,.065,.086),(1,.132,.015)),
    ('nyx',(.14,.19,.33),(.065,.61,1)),
    ('bramm',(.025,.122,.096),(.11,.87,.46)),
    ('zephra',(.27,.018,.034),(.49,.13,.84))]:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=os.path.abspath('media-src/mixamo/'+name+'_idle.fbx'))
    arm=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE')
    arm.animation_data.action.name='Idle'
    for o in list(bpy.context.scene.objects):
        if o.type!='MESH' or len(o.data.vertices)<100: continue
        bpy.context.view_layer.objects.active=o
        sub=o.modifiers.new('Contour','SUBSURF')
        sub.levels=sub.render_levels=1
        sub.uv_smooth='PRESERVE_BOUNDARIES'
        bpy.ops.object.modifier_move_to_index(modifier=sub.name,index=0)
        bpy.ops.object.modifier_apply(modifier=sub.name)
    points,polys,weights,surfaces=[],[],{},[]
    outfit(name)
    data=bpy.data.meshes.new(name+'_regalia')
    data.from_pydata(points,[],polys)
    data.update()
    obj=bpy.data.objects.new(data.name,data)
    bpy.context.collection.objects.link(obj)
    for mat in [material('Alloy',alloy,.63,.31),material('Trim',(.69,.375,.094) if name!='bramm' else (.22,.30,.29),.82,.26),material('Gem',gemstone,.36,.19)]:
        data.materials.append(mat)
    for face,(slot,smooth) in zip(data.polygons,surfaces):
        face.material_index=slot
        face.use_smooth=smooth
    for bone,idx in weights.items():
        obj.vertex_groups.new(name='mixamorig:'+bone).add(idx,1,'REPLACE')
    obj.modifiers.new('Rig','ARMATURE').object=arm
    obj.parent=arm
    obj.matrix_parent_inverse=arm.matrix_world.inverted()
    path=os.path.abspath('public/models/ascendant/'+name+'.glb')
    bpy.ops.export_scene.gltf(filepath=path,export_format='GLB',export_image_format='JPEG',export_jpeg_quality=94,
                              export_animation_mode='ACTIONS',export_yup=True)
    print("BUILT",path,os.stat(path).st_size)
