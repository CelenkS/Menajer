# Menajer — procedural footballer for sprite baking (Blender 5.3, Cycles CPU, headless).
# Run:  venv/bin/python player_rig.py -- <mode> <outdir>      mode: test | full
#
# Canonical model space: character faces +X, left = +Y, up = +Z, ground z=0.
# Joint hierarchy = Empties (rigid parts parented to joints, no armature/skin weights:
# at ~90 px tall, rigid lofted segments with overlapping joints are indistinguishable from skinning).
#
# SIGN CONVENTIONS (all angles in degrees, see flex()/etc helpers):
#   hip/shoulder flex  (limb swings forward, +X)  -> rot.y = -a
#   knee flex          (foot swings backward)     -> rot.y = +a   (only positive values are anatomical)
#   elbow flex         (forearm swings forward)   -> rot.y = -a
#   ankle plantarflex  (toes point down)          -> rot.y = +a
#   spine/head lean forward                       -> rot.y = +a
#   abduction: left limb (+Y) -> rot.x = +a, right limb -> rot.x = -a
import bpy, bmesh, math, sys, os, json, time
from mathutils import Vector, Euler, Matrix
from bpy_extras.object_utils import world_to_camera_view
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import exr

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
MODE = argv[0] if argv else 'test'
OUT = argv[1] if len(argv) > 1 else 'out'
ONLY = argv[2] if len(argv) > 2 else None          # optional anim filter for partial re-bakes
os.makedirs(OUT, exist_ok=True)
R = math.radians

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'
sc.cycles.samples = 40; sc.cycles.use_adaptive_sampling = False; sc.cycles.use_denoising = False
sc.cycles.max_bounces = 4; sc.cycles.diffuse_bounces = 2; sc.cycles.glossy_bounces = 1
sc.cycles.transmission_bounces = 0; sc.cycles.transparent_max_bounces = 2; sc.cycles.caustics_reflective = False; sc.cycles.caustics_refractive = False
sc.render.film_transparent = True; sc.cycles.filter_width = 1.5
sc.view_settings.view_transform = 'Standard'; sc.view_settings.look = 'None'
sc.render.threads_mode = 'AUTO'

# ---------------- world & lights ----------------
# Key: matches the game's single light (shadows fall to +x, +y_screen i.e. towards camera) -> light from top-left-back.
W = bpy.data.worlds.new('w'); sc.world = W; W.use_nodes = True
bg = W.node_tree.nodes['Background']; bg.inputs[0].default_value = (0.62, 0.64, 0.66, 1); bg.inputs[1].default_value = 0.55
def sun(name, rot, energy, ang):
    l = bpy.data.lights.new(name, 'SUN'); l.energy = energy; l.angle = R(ang)
    o = bpy.data.objects.new(name, l); sc.collection.objects.link(o)
    d = Vector(rot).normalized()                       # direction light travels
    o.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler(); return o
sun('key', (0.0, -0.40, -1.15), 3.4, 10)   # no lateral component: sprites are mirrored for left-facing views
sun('fill', (0.0, 0.9, -0.55), 1.05, 35)              # soft fill from camera side so faces/kit fronts read
sun('rim', (0.0, -1.0, -0.25), 0.9, 15)               # back rim for silhouette separation on grass

# ---------------- materials (white-lit; per-material AOV coverage) ----------------
LAYERS = ['shirt', 'stripe', 'trim', 'shorts', 'socks', 'boots', 'hands']
vl = sc.view_layers[0]
for n in LAYERS:
    a = vl.aovs.add(); a.name = n; a.type = 'VALUE'

def mat(name, aov=None, rough=0.55, col=0.8, bump=0.0, bump_scale=60.0, stripes=False, sheen=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; N = nt.nodes; L = nt.links
    b = N['Principled BSDF']; b.inputs['Base Color'].default_value = (col, col, col, 1); b.inputs['Roughness'].default_value = rough
    if 'Specular IOR Level' in b.inputs: b.inputs['Specular IOR Level'].default_value = 0.3
    if sheen and 'Sheen Weight' in b.inputs: b.inputs['Sheen Weight'].default_value = sheen
    if bump:
        nz = N.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = bump_scale; nz.inputs['Detail'].default_value = 6
        bp = N.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = bump; bp.inputs['Distance'].default_value = 0.004
        L.new(nz.outputs['Fac'], bp.inputs['Height']); L.new(bp.outputs['Normal'], b.inputs['Normal'])
    if aov:
        o = N.new('ShaderNodeOutputAOV'); o.aov_name = aov; o.inputs['Value'].default_value = 1.0
    if stripes:  # vertical stripes in object space (lateral axis = Y), AA'd by AOV filtering
        tc = N.new('ShaderNodeTexCoord'); sep = N.new('ShaderNodeSeparateXYZ'); L.new(tc.outputs['Object'], sep.inputs[0])
        mul = N.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'; mul.inputs[1].default_value = 2 * math.pi / 0.105
        L.new(sep.outputs['Y'], mul.inputs[0])
        s = N.new('ShaderNodeMath'); s.operation = 'COSINE'; L.new(mul.outputs[0], s.inputs[0])
        gt = N.new('ShaderNodeMath'); gt.operation = 'GREATER_THAN'; gt.inputs[1].default_value = 0.0; L.new(s.outputs[0], gt.inputs[0])
        o2 = N.new('ShaderNodeOutputAOV'); o2.aov_name = 'stripe'; L.new(gt.outputs[0], o2.inputs['Value'])
    return m
M = {
    'shirt': mat('shirt', 'shirt', 0.62, bump=0.08, bump_scale=140, sheen=0.3),
    'shirtS': mat('shirtS', 'shirt', 0.62, bump=0.08, bump_scale=140, sheen=0.3, stripes=True),  # torso panel
    'trim': mat('trim', 'trim', 0.55),
    'shorts': mat('shorts', 'shorts', 0.5, sheen=0.3),
    'socks': mat('socks', 'socks', 0.75, bump=0.12, bump_scale=220),
    'skin': mat('skin', None, 0.48, col=0.82),
    'hands': mat('hands', 'hands', 0.5, col=0.82),
    'boots': mat('boots', 'boots', 0.28),
    'eye': mat('eye', 'boots', 0.3, col=0.15),
    'hair': mat('hair', None, 0.6, col=0.8, bump=0.03, bump_scale=420),
}
PREVIEW = {'shirt': (0.72, 0.06, 0.1), 'shirtS': (0.72, 0.06, 0.1), 'trim': (0.95, 0.95, 0.95), 'shorts': (0.95, 0.95, 0.95), 'socks': (0.72, 0.06, 0.1),
           'skin': (0.62, 0.42, 0.3), 'hands': (0.62, 0.42, 0.3), 'boots': (0.03, 0.03, 0.035), 'eye': (0.02, 0.02, 0.02), 'hair': (0.06, 0.04, 0.03)}

# ---------------- skeleton ----------------
J = {}
def joint(name, parent, loc):
    e = bpy.data.objects.new(name, None); sc.collection.objects.link(e); e.empty_display_size = 0.05
    if parent: e.parent = J[parent]
    e.location = loc; e.rotation_mode = 'XYZ'; J[name] = e; return e
joint('root', None, (0, 0, 0))
joint('pelvis', 'root', (0, 0, 0.95))
joint('spine', 'pelvis', (0, 0, 0.09))            # waist 1.04
joint('chest', 'spine', (0, 0, 0.20))             # 1.24 (twist/lean split for nicer run)
joint('neck', 'chest', (0, 0, 0.255))             # 1.495
joint('head', 'neck', (0, 0, 0.085))              # 1.58 (chin level)
for s, y in (('L', 1), ('R', -1)):
    joint('shoulder.' + s, 'chest', (-0.005, 0.188 * y, 0.205))     # 1.445
    joint('elbow.' + s, 'shoulder.' + s, (0, 0, -0.29))
    joint('wrist.' + s, 'elbow.' + s, (0, 0, -0.255))
    joint('hip.' + s, 'pelvis', (0, 0.094 * y, -0.03))              # 0.92
    joint('knee.' + s, 'hip.' + s, (0, 0, -0.43))                   # 0.49
    joint('ankle.' + s, 'knee.' + s, (0, 0, -0.41))                 # 0.08

PARTS = []   # (obj, kind) kind: body | hair_<style>
def finish(o, m, parent, sub=2, kind='body', smooth=True):
    o.data.materials.append(M[m]); o.parent = J[parent]
    if smooth:
        for p in o.data.polygons: p.use_smooth = True
    if sub:
        md = o.modifiers.new('sub', 'SUBSURF'); md.levels = 1; md.render_levels = sub
    o['mat'] = m; PARTS.append((o, kind)); return o

def loft(name, m, parent, rings, axis='z', sides=20, caps=(True, True), sub=2, kind='body'):
    """rings: (t, ra, rb, ca, cb). axis z: (ca+ra cos, cb+rb sin, t); axis x: (t, ca+ra cos, cb+rb sin)."""
    me = bpy.data.meshes.new(name); bm = bmesh.new(); vs = []
    def P(t, a, b):
        return (a, b, t) if axis == 'z' else (t, a, b)
    for (t, ra, rb, ca, cb) in rings:
        ring = []
        for i in range(sides):
            th = 2 * math.pi * i / sides
            ring.append(bm.verts.new(P(t, ca + ra * math.cos(th), cb + rb * math.sin(th))))
        vs.append(ring)
    for k in range(len(vs) - 1):
        for i in range(sides):
            j = (i + 1) % sides; bm.faces.new((vs[k][i], vs[k][j], vs[k + 1][j], vs[k + 1][i]))
    for end, idx, sgn in ((0, 0, -1), (1, -1, 1)):
        if not caps[end]: continue
        t, ra, rb, ca, cb = rings[idx]; dt = sgn * min(ra, rb) * 0.55
        pole = bm.verts.new(P(t + dt, ca, cb))
        for i in range(sides):
            j = (i + 1) % sides
            bm.faces.new((vs[idx][i], vs[idx][j], pole) if sgn > 0 else (vs[idx][j], vs[idx][i], pole))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o)
    return finish(o, m, parent, sub, kind)

def blob(name, m, parent, loc, size, sub=2, kind='body', seg=24, cut=None, displace=None):
    me = bpy.data.meshes.new(name); bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=seg // 2, radius=1.0)
    for v in bm.verts:
        v.co = Vector((v.co.x * size[0] + loc[0], v.co.y * size[1] + loc[1], v.co.z * size[2] + loc[2]))
    if cut:  # delete verts below a plane z < c0 + c1*x (hair hairlines)
        bad = [v for v in bm.verts if v.co.z < cut[0] + cut[1] * v.co.x + (cut[2] * abs(v.co.y) if len(cut) > 2 else 0)]
        bmesh.ops.delete(bm, geom=bad, context='VERTS')
    bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o)
    finish(o, m, parent, sub, kind)
    if displace:
        tx = bpy.data.textures.new(name + '_tx', 'CLOUDS'); tx.noise_scale = displace[1]; tx.noise_depth = 2
        d = o.modifiers.new('disp', 'DISPLACE'); d.texture = tx; d.strength = displace[0]; d.mid_level = 0.5
    return o

# ---------------- body geometry (meters, athlete ~1.84 m, 7.1 heads) ----------------
# torso / shirt (spine joint at waist 1.04; chest joint 0.20 above)
loft('torso_low', 'shirtS', 'spine', [(-0.07, 0.096, 0.148, 0.008, 0), (0.02, 0.104, 0.150, 0.004, 0),
                                       (0.12, 0.110, 0.158, 0.010, 0), (0.22, 0.120, 0.172, 0.012, 0)], caps=(True, True))
loft('torso_up', 'shirtS', 'chest', [(-0.06, 0.118, 0.168, 0.012, 0), (0.04, 0.126, 0.186, 0.014, 0), (0.12, 0.128, 0.198, 0.012, 0),
                                      (0.19, 0.118, 0.206, 0.000, 0), (0.235, 0.088, 0.170, -0.008, 0), (0.262, 0.050, 0.085, -0.010, 0)], caps=(True, True))
loft('collar', 'trim', 'chest', [(0.236, 0.066, 0.072, 0.006, 0), (0.262, 0.058, 0.064, 0.004, 0), (0.272, 0.054, 0.060, 0.002, 0)], caps=(False, False), sides=24)
loft('neckm', 'skin', 'neck', [(-0.03, 0.054, 0.058, 0.0, 0), (0.05, 0.050, 0.053, 0.006, 0), (0.12, 0.052, 0.052, 0.012, 0)])
# shorts: pelvis shell + leg tubes riding the thighs
loft('shorts_p', 'shorts', 'pelvis', [(0.16, 0.110, 0.158, 0.0, 0), (0.06, 0.116, 0.170, -0.004, 0), (-0.04, 0.114, 0.176, -0.008, 0),
                                       (-0.10, 0.098, 0.150, -0.006, 0), (-0.13, 0.070, 0.090, 0.0, 0)])
# head (head joint at chin level 1.58); face points +X
loft('head', 'skin', 'head', [(-0.035, 0.050, 0.052, -0.012, 0), (-0.005, 0.070, 0.058, 0.032, 0), (0.035, 0.092, 0.073, 0.018, 0),
                               (0.085, 0.102, 0.080, 0.006, 0), (0.135, 0.106, 0.083, -0.002, 0), (0.185, 0.100, 0.081, -0.010, 0),
                               (0.225, 0.080, 0.067, -0.016, 0), (0.248, 0.045, 0.040, -0.020, 0)], sides=24)
blob('nose', 'skin', 'head', (0.103, 0, 0.098), (0.022, 0.014, 0.028), seg=12)
for s, y in (('L', 1), ('R', -1)):
    blob('ear.' + s, 'skin', 'head', (-0.008, 0.083 * y, 0.115), (0.016, 0.011, 0.030), seg=12)
    blob('eye.' + s, 'eye', 'head', (0.093, 0.034 * y, 0.128), (0.010, 0.013, 0.008), seg=12, sub=1)
    blob('brow.' + s, 'hair', 'head', (0.100, 0.034 * y, 0.150), (0.008, 0.022, 0.0055), seg=12, sub=1)
    # arms
    loft('sleeve.' + s, 'shirt', 'shoulder.' + s, [(0.035, 0.052, 0.050, 0.0, 0), (-0.02, 0.064, 0.060, 0.0, 0), (-0.10, 0.060, 0.058, 0.002, 0), (-0.155, 0.056, 0.054, 0.004, 0)],
         caps=(True, False))
    loft('cuff.' + s, 'trim', 'shoulder.' + s, [(-0.150, 0.057, 0.055, 0.004, 0), (-0.172, 0.055, 0.052, 0.004, 0)], caps=(False, False))
    loft('uarm.' + s, 'skin', 'shoulder.' + s, [(-0.10, 0.050, 0.049, 0.004, 0), (-0.16, 0.048, 0.046, 0.008, 0), (-0.24, 0.040, 0.040, 0.002, 0), (-0.295, 0.036, 0.037, -0.004, 0)])
    loft('farm.' + s, 'skin', 'elbow.' + s, [(0.01, 0.036, 0.037, -0.004, 0), (-0.06, 0.041, 0.038, 0.004, 0), (-0.18, 0.030, 0.029, 0.002, 0), (-0.25, 0.024, 0.026, 0.0, 0)])
    loft('hand.' + s, 'hands', 'wrist.' + s, [(0.005, 0.026, 0.020, 0.0, 0), (-0.04, 0.040, 0.022, 0.006, 0), (-0.10, 0.042, 0.020, 0.010, 0), (-0.15, 0.030, 0.016, 0.012, 0)])
    # legs
    loft('shortleg.' + s, 'shorts', 'hip.' + s, [(0.07, 0.095, 0.096, 0.0, 0.004 * y), (-0.06, 0.098, 0.100, 0.0, 0.006 * y), (-0.20, 0.096, 0.098, 0.004, 0.008 * y)],
         caps=(True, False))
    loft('thigh.' + s, 'skin', 'hip.' + s, [(-0.10, 0.084, 0.082, 0.004, 0), (-0.20, 0.078, 0.072, 0.010, 0), (-0.32, 0.062, 0.058, 0.006, 0), (-0.43, 0.050, 0.048, 0.006, 0)])
    blob('kneecap.' + s, 'skin', 'knee.' + s, (0.018, 0, 0.0), (0.040, 0.046, 0.050), seg=16)
    loft('sockband.' + s, 'trim', 'knee.' + s, [(-0.045, 0.054, 0.052, -0.004, 0), (-0.085, 0.056, 0.054, -0.008, 0)], caps=(False, False))
    loft('sock.' + s, 'socks', 'knee.' + s, [(-0.03, 0.050, 0.049, -0.002, 0), (-0.09, 0.054, 0.052, -0.008, 0), (-0.16, 0.054, 0.050, -0.012, 0),
                                              (-0.27, 0.040, 0.037, -0.004, 0), (-0.36, 0.032, 0.031, 0.0, 0), (-0.425, 0.036, 0.034, 0.004, 0)])
    # boot (ankle joint 0.08 above ground): lofted along +X, sole at z=-0.08
    loft('boot.' + s, 'boots', 'ankle.' + s, [(-0.080, 0.030, 0.030, -0.040, 0), (-0.060, 0.040, 0.052, -0.030, 0), (-0.010, 0.045, 0.062, -0.022, 0),
                                               (0.050, 0.047, 0.046, -0.038, 0), (0.120, 0.046, 0.034, -0.048, 0), (0.170, 0.038, 0.026, -0.054, 0), (0.200, 0.022, 0.018, -0.060, 0)],
         axis='x', sides=20)

# ---------------- hair variants (parented to head) ----------------
HAIR = ['short', 'afro', 'long', 'buzz']
blob('hair_short', 'hair', 'head', (-0.010, 0, 0.138), (0.118, 0.094, 0.142), seg=40, cut=(0.150, 0.55, 0.12), kind='hair_short', displace=(0.010, 0.025))
blob('hair_afro', 'hair', 'head', (-0.020, 0, 0.175), (0.140, 0.128, 0.128), seg=40, cut=(0.135, 0.65, 0.0), kind='hair_afro', displace=(0.020, 0.018))
blob('hair_long', 'hair', 'head', (-0.010, 0, 0.138), (0.120, 0.096, 0.144), seg=40, cut=(0.150, 0.60, 0.15), kind='hair_long', displace=(0.008, 0.03))
loft('hair_long_b', 'hair', 'head', [(0.19, 0.060, 0.085, -0.050, 0), (0.10, 0.066, 0.095, -0.070, 0), (0.00, 0.056, 0.090, -0.078, 0),
                                       (-0.09, 0.040, 0.078, -0.080, 0), (-0.13, 0.020, 0.055, -0.072, 0)], kind='hair_long')
blob('hair_buzz', 'hair', 'head', (-0.006, 0, 0.134), (0.112, 0.089, 0.138), seg=40, cut=(0.140, 0.65, 0.2), kind='hair_buzz', displace=(0.003, 0.02))

# ---------------- ANIME STYLE (Menajer v2 anime pass) ----------------
# bigger head (scaled at the chin joint, hair and face follow), slimmer limbs and waist, spiky hair with front bangs.
from mathutils import Quaternion
HEAD_K = float(os.environ.get('AN_HEAD', '1.4'))
J['head'].scale = (HEAD_K, HEAD_K, HEAD_K * 0.9)   # rounder face
J['neck'].location = (0, 0, 0.075)
for o, k in PARTS:
    n = o.name.split('.')[0]
    if n in ('uarm', 'farm', 'thigh', 'sock', 'kneecap', 'sleeve', 'cuff', 'shortleg', 'sockband'): o.scale = (0.86, 0.86, 1.0)
    elif n in ('torso_low', 'shorts_p'): o.scale = (0.9, 0.9, 1.0)
    elif n == 'torso_up': o.scale = (0.93, 0.95, 1.0)
    elif n in ('nose', 'eye', 'brow'):
        # scale these small parts about their own centre (mesh data), not about the head joint
        k = {'nose': (0.6, 0.6, 0.5), 'eye': (1.0, 1.7, 2.3), 'brow': (1.0, 1.1, 1.0)}[n]
        sh = {'nose': (-0.006, 0, 0.008), 'eye': (0.0, 0.006 * (1 if o.name.endswith('L') else -1), -0.006), 'brow': (0, 0.004 * (1 if o.name.endswith('L') else -1), 0.006)}[n]
        cen = sum((v.co for v in o.data.vertices), Vector()) / len(o.data.vertices)
        for v in o.data.vertices: v.co = Vector((cen.x + (v.co.x - cen.x) * k[0] + sh[0], cen.y + (v.co.y - cen.y) * k[1] + sh[1], cen.z + (v.co.z - cen.z) * k[2] + sh[2]))
def spike(name, kind, base, direc, length, r):
    me = bpy.data.meshes.new(name); bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=True, segments=8, radius1=r, radius2=0.0, depth=length)
    for v in bm.verts: v.co.z += length / 2
    q = Vector((0, 0, 1)).rotation_difference(Vector(direc).normalized())
    for v in bm.verts: v.co = q @ v.co + Vector(base)
    bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o)
    return finish(o, 'hair', 'head', 0, kind)
C0 = Vector((-0.010, 0, 0.138)); RAD = Vector((0.118, 0.094, 0.142))
def on_head(az, el, k=0.9):
    d = Vector((math.cos(R(el)) * math.cos(R(az)), math.cos(R(el)) * math.sin(R(az)), math.sin(R(el))))
    return C0 + Vector((d.x * RAD.x, d.y * RAD.y, d.z * RAD.z)) * k, d
def spiky(kind, scale=1.0, back=0.0):
    # a few big swept spikes (all leaning back and up, like gelled anime hair) plus front bangs
    i = 0
    for el, az, ln, rr in ((78, 180, 0.12, 0.055), (60, 150, 0.12, 0.052), (60, 210, 0.12, 0.052), (55, 180, 0.13, 0.055),
                           (35, 130, 0.10, 0.048), (35, 230, 0.10, 0.048), (30, 170, 0.11, 0.05), (30, 190, 0.11, 0.05),
                           (70, 100, 0.09, 0.045), (70, 260, 0.09, 0.045), (45, 95, 0.08, 0.04), (45, 265, 0.08, 0.04)):
        b, d = on_head(az, el, 0.85); dd = d * 0.45 + Vector((-1.0 - back, 0, 0.75 - back * 0.6))
        spike(f'{kind}_sp{i}', kind, b, dd, ln * scale, rr * scale); i += 1
    for az, ln in ((-30, 0.075), (0, 0.085), (30, 0.075)):    # front bangs falling over the forehead
        b, d = on_head(az, 52, 0.95); spike(f'{kind}_bang{az}', kind, b, Vector((0.6, math.sin(R(az)) * 0.5, -0.85)), ln * scale, 0.034 * scale)
spiky('hair_short')
spiky('hair_long', 1.15, back=0.4)

# ---------------- camera (ortho, 35 deg elevation) ----------------
ELEV = R(35); PPM = 120.0; RES = (320, 320); ANCHOR = (160, 200)
if os.environ.get('T3TALL'): RES = (320, 440); ANCHOR = (160, 320)
if os.environ.get('T3DIVE'): RES = (400, 460); ANCHOR = (200, 340)   # T3 r5: keeper dives seen from every side (body spans ~2.7 m)   # T3: room for arms overhead (claim/punch)   # 2x bake: 120 px/m; ground point under pelvis at ANCHOR
cam = bpy.data.cameras.new('cam'); cam.type = 'ORTHO'; cam.ortho_scale = RES[0] / PPM
co = bpy.data.objects.new('cam', cam); sc.collection.objects.link(co); sc.camera = co
fwd = Vector((0, math.cos(ELEV), -math.sin(ELEV))); up = Vector((0, math.sin(ELEV), math.cos(ELEV)))
centre = Vector((0, 0, 0)) + up * ((ANCHOR[1] - RES[1] / 2) / PPM) + Vector((-(ANCHOR[0] - RES[0] / 2) / PPM, 0, 0))
co.location = centre - fwd * 12; co.rotation_euler = Euler((math.pi / 2 - ELEV, 0, 0))
cam.clip_end = 40
sc.render.resolution_x, sc.render.resolution_y = RES; sc.render.resolution_percentage = 100


# ---------------- T3 r5: keeper saves in the keeper's own body frame ----------------
# Sided anims end in L/R = the keeper's OWN left/right (left = +Y when facing +X). Baked for all 5 view directions, so a
# dive always runs along the goal line whatever the camera. Roll about the body's forward axis: his left -> negative X roll.
GKD_SIDED = ('gkdM', 'gkdL', 'gkdH', 'gktip', 'gkdC', 'gkup', 'gkblk')
def lay(roll, hz, sgn, yaw):
    """roll the whole body sideways (degrees, towards his left if sgn=+1) and put the pelvis at height hz over the anchor"""
    J['root'].rotation_euler = (R(-roll * sgn), 0, R(yaw)); place_pelvis(hz)
def sleg(near, s, flex, knee, ankle=0.0, abd=0.0):
    """leg by role: near = the leg on the dive side; abd > 0 always opens towards that leg's own side"""
    leg(s if near else ('R' if s == 'L' else 'L'), flex, knee, ankle, abd)
def sarm(near, s, flex, elbow, abd=8.0, twist=0.0):
    arm(s if near else ('R' if s == 'L' else 'L'), flex, elbow, abd, twist)
def gk_pose(anim, i, yaw):
    if anim in ('gkspread', 'gkpar'):
        if anim == 'gkspread':   # one-on-one: rush, then make himself big (star), then low spread block
            if i == 0: leg('L', 42, 74, -8, 10); leg('R', -12, 34, 26, -6); arm('L', 40, 30, 52); arm('R', 40, 30, 52); rot('spine', y=30); rot('head', y=-20); ground(sides=('L',))
            elif i == 1: leg('L', 30, 52, 0, 42); leg('R', 6, 14, 10, 34); arm('L', 24, 12, 104); arm('R', 24, 12, 104); rot('spine', y=12); rot('head', y=-14); place_pelvis(0.80)
            else: leg('L', 84, 112, 10, 16); leg('R', 4, 8, 20, 58); arm('L', 30, 12, 92); arm('R', 30, 12, 92); rot('spine', y=8); rot('head', y=-12); place_pelvis(0.52)
        else:                    # standing parry: strong hands pushed through the ball, then up and away
            leg('L', 28, 46, -8, 10); leg('R', 28, 46, -8, 10)
            if i == 0: arm('L', 86, 16, 18, 10); arm('R', 86, 16, 18, 10); rot('spine', y=14); rot('head', y=-8)
            else: arm('L', 124, 4, 26, 16); arm('R', 124, 4, 26, 16); rot('spine', y=2); rot('head', y=-16)
            ground()
        return
    kind, side = anim[:-1], anim[-1]; sg = 1 if side == 'L' else -1; S = side
    if kind in ('gkdM', 'gkdH', 'gktip', 'gkdL') and i == 0:   # set: weight on the balls of the feet, first lean onto the near leg
        sleg(True, S, 38, 70, -14, 16); sleg(False, S, 30, 56, -10, 8); sarm(True, S, 40, 48, 46, 10); sarm(False, S, 40, 48, 38, 10)
        rot('spine', y=22); rot('head', y=-14, x=-6 * sg); J['root'].rotation_euler = (R(-8 * sg), 0, R(yaw)); ground(); return
    if kind == 'gkdM':      # mid-height dive: push off the near leg, fly, full extension at the ball, land on the side
        if i == 1: sleg(True, S, 24, 60, 4, 30); sleg(False, S, -8, 18, 30, 6); sarm(True, S, 30, 30, 112); sarm(False, S, 40, 40, 92); rot('spine', y=10)
        elif i == 2: sleg(True, S, 16, 40, 10, 20); sleg(False, S, -6, 18, 30, 8); sarm(True, S, 16, 18, 150); sarm(False, S, 24, 22, 138); rot('spine', y=4)
        elif i == 3: sleg(True, S, 10, 22, 20, 12); sleg(False, S, -4, 12, 30, 4); sarm(True, S, 10, 4, 172); sarm(False, S, 14, 6, 164); rot('spine', y=2)
        elif i == 4: sleg(True, S, 22, 40, 20, 10); sleg(False, S, 12, 30, 24, 4); sarm(True, S, 30, 20, 150); sarm(False, S, 36, 26, 138); rot('spine', y=8)
        else: sleg(True, S, 30, 52, 20, 6); sleg(False, S, 46, 72, 20, 2); sarm(True, S, 84, 44, 58); sarm(False, S, 88, 52, 44); rot('spine', y=14)
        rot('head', y=-8, x=-12 * sg)
        if i == 1: J['root'].rotation_euler = (R(-28 * sg), 0, R(yaw)); ground(sides=(S,))
        else: lay((55, 74, 84, 90)[i - 2], (0.92, 0.84, 0.44, 0.16)[i - 2], sg, yaw)
    elif kind == 'gkdH':    # high dive: far knee drives, take-off from the near leg, arms up, full stretch to the top corner
        if i == 1: sleg(True, S, -6, 16, 30, 14); sleg(False, S, 64, 84, 0, 4); sarm(True, S, 20, 20, 150); sarm(False, S, 20, 24, 140); rot('spine', y=4)
        elif i == 2: sleg(True, S, -2, 10, 30, 12); sleg(False, S, 42, 60, 10, 6); sarm(True, S, 10, 8, 170); sarm(False, S, 12, 10, 164); rot('spine', y=0)
        elif i == 3: sleg(True, S, 4, 10, 30, 10); sleg(False, S, 14, 24, 24, 4); sarm(True, S, 6, 0, 178); sarm(False, S, 8, 2, 174); rot('spine', y=-2)
        elif i == 4: sleg(True, S, 18, 30, 24, 8); sleg(False, S, 20, 36, 20, 4); sarm(True, S, 22, 16, 158); sarm(False, S, 26, 20, 148); rot('spine', y=6)
        else: sleg(True, S, 30, 52, 20, 6); sleg(False, S, 46, 72, 20, 2); sarm(True, S, 84, 44, 58); sarm(False, S, 88, 52, 44); rot('spine', y=14)
        rot('head', y=-16, x=-12 * sg)
        if i == 1: J['root'].rotation_euler = (R(-16 * sg), 0, R(yaw)); ground(0.10, sides=(S,))
        else: lay((40, 62, 80, 90)[i - 2], (1.22, 1.30, 0.74, 0.16)[i - 2], sg, yaw)
    elif kind == 'gktip':   # fingertip save over the bar / round the post: top hand flicks, the other tucks
        if i == 1: sleg(True, S, -6, 16, 30, 14); sleg(False, S, 64, 84, 0, 4); sarm(True, S, 20, 20, 156); sarm(False, S, 40, 60, 90); rot('spine', y=4)
        elif i == 2: sleg(True, S, -2, 10, 30, 12); sleg(False, S, 42, 60, 10, 6); sarm(True, S, 8, 4, 176); sarm(False, S, 40, 96, 46); rot('spine', y=0)
        elif i == 3: sleg(True, S, 4, 10, 30, 10); sleg(False, S, 14, 24, 24, 4); sarm(True, S, -10, 28, 178, 34); sarm(False, S, 36, 104, 40); rot('spine', y=-6)
        elif i == 4: sleg(True, S, 18, 30, 24, 8); sleg(False, S, 20, 36, 20, 4); sarm(True, S, 20, 30, 150); sarm(False, S, 40, 80, 60); rot('spine', y=6)
        else: sleg(True, S, 30, 52, 20, 6); sleg(False, S, 46, 72, 20, 2); sarm(True, S, 84, 44, 58); sarm(False, S, 88, 52, 44); rot('spine', y=14)
        rot('head', y=-20, x=-10 * sg)
        if i == 1: J['root'].rotation_euler = (R(-14 * sg), 0, R(yaw)); ground(0.10, sides=(S,))
        else: lay((40, 60, 80, 90)[i - 2], (1.24, 1.34, 0.76, 0.16)[i - 2], sg, yaw)
    elif kind == 'gkdL':    # low ball: collapse dive, the near knee gives way and the hands go down along the turf
        if i == 1: sleg(True, S, 30, 92, 0, 44); sleg(False, S, 8, 36, 10, 6); sarm(True, S, 62, 22, 72); sarm(False, S, 66, 26, 58); rot('spine', y=30)
        elif i == 2: sleg(True, S, 24, 70, 10, 30); sleg(False, S, 4, 30, 20, 6); sarm(True, S, 26, 14, 128); sarm(False, S, 32, 16, 116); rot('spine', y=22)
        elif i == 3: sleg(True, S, 18, 50, 20, 16); sleg(False, S, 6, 26, 24, 4); sarm(True, S, 14, 6, 150); sarm(False, S, 20, 8, 142); rot('spine', y=16)
        elif i == 4: sleg(True, S, 24, 50, 20, 10); sleg(False, S, 20, 44, 20, 4); sarm(True, S, 24, 18, 138); sarm(False, S, 30, 22, 128); rot('spine', y=14)
        else: sleg(True, S, 30, 52, 20, 6); sleg(False, S, 46, 72, 20, 2); sarm(True, S, 84, 44, 58); sarm(False, S, 88, 52, 44); rot('spine', y=14)
        rot('head', y=-4, x=-10 * sg)
        if i == 1: J['root'].rotation_euler = (R(-30 * sg), 0, R(yaw)); ground(sides=(S, 'R' if S == 'L' else 'L'))
        else: lay((64, 82, 88, 90)[i - 2], (0.40, 0.24, 0.18, 0.16)[i - 2], sg, yaw)
    elif kind == 'gkdC':    # diving catch: ball pulled into the chest on the way down, curled up on landing
        if i == 0: sleg(True, S, 26, 46, 20, 8); sleg(False, S, 30, 52, 20, 4); sarm(True, S, 70, 112, 30, 30); sarm(False, S, 74, 116, 26, 30); rot('spine', y=16); lay(84, 0.44, sg, yaw)
        else: sleg(True, S, 40, 70, 20, 4); sleg(False, S, 56, 88, 20, 2); sarm(True, S, 62, 122, 22, 34); sarm(False, S, 66, 124, 18, 34); rot('spine', y=26); rot('head', y=10); lay(90, 0.17, sg, yaw)
    elif kind == 'gkup':    # back up from the side: push on the bottom hand, knee, rise
        if i == 0: sleg(True, S, 64, 100, 10, 8); sleg(False, S, 56, 96, 10, 4); sarm(True, S, 30, 50, 40); sarm(False, S, 50, 40, 30); rot('spine', y=30); rot('head', y=-16); lay(56, 0.34, sg, yaw)
        elif i == 1: sleg(True, S, 86, 98, 0, 6); sleg(False, S, -8, 100, 10, 6); sarm(True, S, 40, 30, 20); sarm(False, S, 30, 24, 20); rot('spine', y=28); rot('head', y=-14); J['root'].rotation_euler = (R(-14 * sg), 0, R(yaw)); place_pelvis(0.50)
        else: sleg(True, S, 40, 62, -8, 10); sleg(False, S, 30, 54, -8, 8); sarm(True, S, 36, 46, 30); sarm(False, S, 36, 46, 30); rot('spine', y=20); rot('head', y=-12); ground()
    elif kind == 'gkblk':   # near post: short side-step, then a wide block (near leg out along the turf, far knee down)
        if i == 0: sleg(True, S, 20, 40, -6, 26); sleg(False, S, 24, 44, -6, 4); sarm(True, S, 30, 40, 44); sarm(False, S, 30, 40, 36); rot('spine', y=18); rot('head', y=-10); ground()
        elif i == 1: sleg(True, S, 34, 60, -4, 34); sleg(False, S, 34, 60, -4, 14); sarm(True, S, 40, 24, 62); sarm(False, S, 40, 24, 52); rot('spine', y=24); rot('head', y=-12); ground()
        else: sleg(True, S, 6, 8, 20, 62); sleg(False, S, 84, 112, 10, 8); sarm(True, S, 30, 10, 86); sarm(False, S, 34, 12, 70); rot('spine', y=10); rot('head', y=-10)
        if i == 2: J['root'].rotation_euler = (R(-10 * sg), 0, R(yaw)); place_pelvis(0.50)

# ---------------- posing ----------------
def reset():
    for e in J.values(): e.rotation_euler = (0, 0, 0)
    J['root'].location = (0, 0, 0); J['root'].rotation_euler = (0, 0, 0)
def rot(j, x=0.0, y=0.0, z=0.0):
    J[j].rotation_euler = (R(x), R(y), R(z))
def leg(s, flex, knee, ankle=0.0, abd=0.0):
    sg = 1 if s == 'L' else -1
    rot('hip.' + s, x=abd * sg, y=-flex); rot('knee.' + s, y=max(0.0, knee)); rot('ankle.' + s, y=ankle)
def arm(s, flex, elbow, abd=8.0, twist=0.0):
    sg = 1 if s == 'L' else -1
    rot('shoulder.' + s, x=abd * sg, y=-flex, z=twist * sg); rot('elbow.' + s, y=-max(0.0, elbow))

def periodic(keys, t):
    """Catmull-Rom through periodic keys [(t, v...)]"""
    t %= 1.0; n = len(keys)
    for i in range(n):
        t0 = keys[i][0]; t1 = keys[(i + 1) % n][0] + (1 if i == n - 1 else 0)
        if t0 <= t < t1 or (i == n - 1):
            tt = t if t >= t0 else t + 1
            u = (tt - t0) / (t1 - t0)
            p0, p1, p2, p3 = keys[(i - 1) % n][1:], keys[i][1:], keys[(i + 1) % n][1:], keys[(i + 2) % n][1:]
            return [0.5 * ((2 * b) + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (-a + 3 * b - 3 * c + d) * u ** 3) for a, b, c, d in zip(p0, p1, p2, p3)]
    return keys[0][1:]

# per-leg run cycle: t, thigh flex, knee flex, ankle plantarflex. stance 0..0.32, swing after.
RUN = [(0.00, 30, 14, -6), (0.10, 18, 36, 2), (0.20, 0, 42, 6), (0.32, -24, 22, 32), (0.42, -20, 72, 24),
       (0.55, 14, 116, 10), (0.68, 50, 98, 0), (0.80, 62, 56, -6), (0.90, 46, 24, -8)]

def ground(extra=0.0, sides=('L', 'R')):
    """Drop/raise root so the lowest boot vertex of the given feet touches z=0 (+extra)."""
    bpy.context.view_layer.update(); lo = 1e9
    for o, k in PARTS:
        if o.name.split('.')[0] == 'boot' and o.name.split('.')[-1] in sides:
            mw = o.matrix_world
            for v in o.data.vertices: lo = min(lo, (mw @ v.co).z)
    J['root'].location.z += -lo + 0.006 + extra   # boot loft sits ~6mm above its sole after subsurf shrink

def pose(anim, i, yaw):
    reset(); J['root'].rotation_euler = (0, 0, R(yaw))
    if anim == 'run':
        p = i / 8.0
        tl = periodic(RUN, p); tr = periodic(RUN, p + 0.5)
        leg('L', tl[0], tl[1], tl[2], 3); leg('R', tr[0], tr[1], tr[2], 3)
        sw = (tl[0] - tr[0]) / 70.0                           # +1: left leg forward
        arm('L', -42 * sw - 6, 88 + 14 * max(0, -sw), 12); arm('R', 42 * sw - 6, 88 + 14 * max(0, sw), 12)
        rot('pelvis', z=-7 * sw); rot('spine', y=9); rot('chest', y=4, z=13 * sw); rot('head', y=-11, z=-5 * sw)
        flight = max(0.0, math.sin((p % 0.5 - 0.32) / 0.18 * math.pi)) if (p % 0.5) >= 0.32 else 0.0
        ground(0.045 * flight)
    elif anim == 'idle':   # ready stance, 2-frame breathing / weight shift
        b = i
        leg('L', 10, 18, -8, 6); leg('R', 6 + 2 * b, 14, -8, 5)
        arm('L', 6, 26 + 6 * b, 11); arm('R', 10, 30 - 4 * b, 10)
        rot('spine', y=5 + b); rot('chest', y=-1 - b * 1.5, z=4); rot('head', y=-5 + b * 2, z=-6)
        ground()
    elif anim == 'shot':   # full-swing right-foot strike: backswing, contact, follow-through, landing
        if i == 3:
            leg('R', 28, 22, 0, -4); leg('L', -22, 44, 30, 4)
            arm('L', 30, 30, 50); arm('R', -10, 34, 40); rot('spine', y=4); rot('chest', z=14); rot('head', y=6); rot('pelvis', z=-10)
            ground(sides=('R',)); bpy.context.view_layer.update(); return post_pose(anim)
        if i == 0:
            leg('L', 18, 30, -4, 4); leg('R', -38, 104, 36, -2)
            arm('L', 30, 40, 58); arm('R', -24, 30, 34); rot('spine', y=-2); rot('chest', y=2, z=-16); rot('head', y=8, z=10); rot('pelvis', z=12)
        elif i == 1:
            leg('L', 12, 26, 0, 4); leg('R', 34, 26, 38, -4)
            arm('L', 14, 30, 72); arm('R', -36, 26, 40); rot('spine', y=10); rot('chest', y=6, z=12); rot('head', y=10); rot('pelvis', z=-8)
        else:
            leg('L', -4, 12, 30, 4); leg('R', 78, 12, 28, -4)
            arm('L', -10, 30, 64); arm('R', 30, 36, 46); rot('spine', y=-10); rot('chest', y=-4, z=18); rot('head', y=10); rot('pelvis', z=-14)
        ground(sides=('L',))
    elif anim == 'dribble':  # close control: short quick strides, low, head over the ball; frame 0 = touch
        p = i / 4.0; tl = periodic(RUN, p); tr = periodic(RUN, p + 0.5)
        leg('L', tl[0] * 0.6, tl[1] * 0.75, tl[2] * 0.6, 4); leg('R', tr[0] * 0.6, tr[1] * 0.75, tr[2] * 0.6, -4)
        if i == 0: leg('R', 34, 18, -12, -4)
        sw = (tl[0] - tr[0]) / 70.0
        arm('L', -24 * sw, 70, 24); arm('R', 24 * sw, 70, 24); rot('spine', y=15); rot('chest', y=4, z=8 * sw); rot('head', y=10)
        ground(0.02 if i in (1, 3) else 0.0)
    elif anim == 'feint':    # shoulder drop one way, push off the other
        if i == 0: leg('L', 10, 30, 0, 24); leg('R', 4, 22, 0, -6); rot('spine', x=12, y=10); rot('chest', x=8, z=-14); arm('L', 0, 40, 44); arm('R', 10, 50, 18)
        else: leg('L', 6, 20, 10, 6); leg('R', 12, 40, 0, -24); rot('spine', x=-12, y=12); rot('chest', x=-6, z=14); arm('L', 10, 50, 20); arm('R', 0, 40, 46)
        rot('head', y=6); ground()
    elif anim == 'pass':     # side-foot pass: hip turned out, short swing
        leg('L', 14, 26, -2, 5)
        f, kn, an = ((-22, 48, 4), (18, 14, -4), (32, 18, -4))[i]; leg('R', f, kn, an, -6); J['hip.R'].rotation_euler.z = R(-48)
        arm('L', 10, 30, 30); arm('R', -6, 30, 36); rot('spine', y=6); rot('chest', z=(-8, 6, 10)[i]); rot('head', y=12)
        ground(sides=('L',))
    elif anim == 'header':   # crouch, jump, nod through the ball
        if i == 0: leg('L', 46, 70, -10, 6); leg('R', 46, 70, -10, -6); arm('L', -30, 20, 20); arm('R', -30, 20, 20); rot('spine', y=18); rot('head', y=-10); ground()
        elif i == 1: leg('L', 12, 34, 40, 6); leg('R', 6, 40, 40, -6); arm('L', 50, 30, 55); arm('R', 50, 30, 55); rot('spine', y=-8); rot('chest', y=-10); rot('head', y=-22); ground(0.38)
        else: leg('L', 22, 52, 30, 6); leg('R', 14, 60, 30, -6); arm('L', 20, 50, 70); arm('R', 20, 50, 70); rot('spine', y=10); rot('chest', y=10); rot('head', y=18); ground(0.30)
    elif anim == 'tackle':   # standing block / shoulder challenge
        if i == 0: leg('L', 52, 58, -10, 6); leg('R', -26, 16, 20, -4); arm('L', 20, 40, 36); arm('R', -20, 30, 40); rot('spine', y=24); rot('head', y=6); ground(sides=('L', 'R'))
        else: leg('L', 22, 34, 0, 12); leg('R', -8, 24, 10, -10); arm('L', 8, 88, 22); arm('R', 16, 60, 30); rot('spine', x=-10, y=10); rot('chest', x=-10, z=22); rot('head', z=-10); ground()
    elif anim == 'slide':    # slide tackle: leading leg extended, on the hip
        tilt = (-52, -64)[i]
        leg('R', (18, 22)[i], 6, -10, -6); leg('L', -24, 96, 10, 10); arm('L', -40, 20, 48); arm('R', 30, 40, 64); rot('head', y=20)
        J['root'].rotation_euler = (R(-10), R(tilt), J['root'].rotation_euler.z); place_pelvis((0.24, 0.20)[i])
    elif anim == 'stumble':  # trip after a foul
        if i == 0: leg('L', 30, 30, 0, 6); leg('R', -40, 72, 30, -6); arm('L', 70, 40, 30); arm('R', 40, 30, 50); rot('spine', y=30); rot('head', y=-12)
        else: leg('L', 10, 30, 20, 6); leg('R', -20, 44, 30, -6); arm('L', 100, 20, 30); arm('R', 90, 30, 40); rot('spine', y=20); rot('head', y=-24)
        J['root'].rotation_euler = (0, R((14, 44)[i]), J['root'].rotation_euler.z); ground(sides=('L',) if i == 0 else ('L', 'R'))
    elif anim == 'getup':    # one knee down -> rising
        if i == 0: leg('L', 86, 96, 0, 6); leg('R', -8, 100, 10, -6); arm('L', 42, 30, 14); arm('R', 24, 20, 20); rot('spine', y=28); rot('head', y=-14); place_pelvis(0.50)
        else: leg('L', 48, 62, 0, 6); leg('R', -16, 34, 20, -6); arm('L', 30, 30, 14); arm('R', 10, 30, 20); rot('spine', y=18); rot('head', y=-8); ground(sides=('L',))
    elif anim == 'celeb':    # airplane run
        p = i * 0.5 + 0.1; tl = periodic(RUN, p); tr = periodic(RUN, p + 0.5)
        leg('L', tl[0] * 0.8, tl[1] * 0.8, tl[2], 4); leg('R', tr[0] * 0.8, tr[1] * 0.8, tr[2], -4)
        arm('L', 0, 8, 86); arm('R', 0, 8, 86); rot('spine', y=4); rot('chest', y=-6, x=(-8, 8)[i]); rot('head', y=-16); ground(0.03)
    elif anim == 'kneeslide':
        leg('L', -4, 86, 34, 8); leg('R', -4, 86, 34, -8); arm('L', 30, 40, 70); arm('R', 30, 40, 70); rot('spine', y=-22); rot('head', y=-24); place_pelvis(0.47)
    elif anim == 'throwin':  # ball behind head -> release
        leg('L', 16, 10, 0, 5); leg('R', -14, 12, 14, -5)
        if i == 0: arm('L', 172, 104, 12); arm('R', 172, 104, 12); rot('spine', y=-16); rot('head', y=-8)
        else: arm('L', 136, 10, 10); arm('R', 136, 10, 10); rot('spine', y=14); rot('head', y=4)
        ground()
    elif anim == 'gkcatch':  # standing catch: hands forward, then ball gathered to chest
        leg('L', 20, 30, -6, 8); leg('R', 18, 30, -6, -8)
        if i == 0: arm('L', 72, 36, 14, 22); arm('R', 72, 36, 14, 22); rot('spine', y=14)
        else: arm('L', 34, 112, 6, 36); arm('R', 34, 112, 6, 36); rot('spine', y=22); rot('head', y=12)
        ground()
    elif anim == 'gkthrow':  # overarm distribution
        if i == 0: leg('L', 26, 14, -6, 4); leg('R', -16, 22, 10, -4); arm('R', -44, 92, 80); arm('L', 62, 10, 22); rot('chest', z=-26); rot('spine', y=-4); ground()
        else: leg('L', 18, 22, 0, 4); leg('R', -24, 30, 36, -4); arm('R', 152, 12, 20); arm('L', 10, 30, 30); rot('chest', z=22, y=10); rot('spine', y=12); ground(sides=('L',))
    elif anim == 'skill_stepover':   # right foot circles over the ball (no touch), shoulder dip, burst the other way
        leg('L', 10, 30, 0, 5); leg('R', 10, 30, 0, -5); arm('L', 0, 50, 30); arm('R', 0, 50, 30); rot('spine', y=12); rot('head', y=10)
        if i == 1: leg('R', 36, 54, -6, -14); J['hip.R'].rotation_euler.z = R(28); rot('chest', z=10)
        elif i == 2: leg('R', 26, 44, 0, 30); rot('spine', x=14, y=12); rot('chest', z=-12); arm('L', 0, 40, 52)
        elif i == 3: leg('R', 4, 34, 0, 24); leg('L', -10, 42, 10, 4); rot('spine', x=18, y=10); arm('L', 0, 40, 56)
        elif i == 4: leg('L', 30, 42, 0, 16); leg('R', -20, 30, 24, -4); rot('spine', x=-14, y=16); rot('chest', z=14); arm('R', 0, 40, 52)
        ground(sides=('L',) if i in (1, 2) else ('L', 'R'))
    elif anim == 'skill_roulette':   # 360 drag-back turn: sole on the ball, body spins clockwise
        J['root'].rotation_euler.z += R(-60 * i)
        so = i % 3 == 0
        leg('R', 24 if so else -6, 30 if so else 22, -22 if so else 10, -8); leg('L', -6 if so else 22, 24 if so else 30, 10 if so else -20, 8)
        arm('L', 0, 40, 46); arm('R', 0, 40, 46); rot('spine', y=8, x=(-6, 6)[i % 2]); rot('head', y=8)
        ground(sides=('L',) if so else ('R',))
    elif anim == 'skill_elastico':   # outside push out, snap back in, go
        arm('L', 0, 40, 40); arm('R', 0, 40, 34); leg('L', 10, 34, 0, 6)
        if i == 0: leg('R', 20, 22, -4, 26); J['hip.R'].rotation_euler.z = R(-30); rot('spine', x=10, y=10)
        elif i == 1: leg('R', 24, 24, -4, -18); J['hip.R'].rotation_euler.z = R(30); rot('spine', x=-14, y=10)
        elif i == 2: leg('R', 30, 52, 0, -10); leg('L', -16, 26, 24, 14); rot('spine', x=-16, y=16)
        else: tl = periodic(RUN, 0.75); tr = periodic(RUN, 0.25); leg('L', *tl, 4); leg('R', *tr, -4); rot('spine', y=14); arm('L', -30, 80, 12); arm('R', 30, 80, 12)
        rot('head', y=8); ground(sides=('L',) if i < 2 else ('L', 'R'))
    elif anim == 'skill_nutmeg':     # poke the ball through, side-step round the defender, burst
        arm('L', 0, 50, 30); arm('R', 0, 50, 30); rot('head', y=10)
        if i == 0: leg('L', 14, 36, 0, 5); leg('R', 8, 30, 0, -5); rot('spine', y=14)
        elif i == 1: leg('L', 12, 34, 0, 5); leg('R', 32, 18, -10, -4); J['hip.R'].rotation_euler.z = R(-30); rot('spine', y=18)
        elif i == 2: leg('L', 10, 40, 0, 26); leg('R', -10, 30, 20, -6); rot('spine', x=-12, y=14); arm('L', 0, 40, 50)
        else: tl = periodic(RUN, 0.0); tr = periodic(RUN, 0.5); leg('L', *tl, 4); leg('R', *tr, -4); rot('spine', y=16); arm('L', -30, 85, 12); arm('R', 30, 85, 12)
        ground(sides=('L',) if i in (1, 2) else ('L', 'R'))
    elif anim == 'skill_heel':       # step over the ball, back-heel flick, look back
        leg('L', 14, 30, 0, 5); arm('L', 10, 40, 30); arm('R', -10, 40, 30)
        if i == 0: leg('R', 22, 22, 0, -5); rot('spine', y=8)
        elif i == 1: leg('R', -28, 92, 32, -5); rot('spine', y=16)
        elif i == 2: leg('R', -44, 112, 42, -5); rot('spine', y=18); rot('head', z=28); rot('chest', z=12)
        else: leg('R', -6, 20, 10, -5); rot('spine', y=6); rot('head', z=36); rot('chest', z=16)
        ground(sides=('L',) if i < 3 else ('L', 'R'))
    elif anim == 'skill_rabona':     # kicking leg wraps behind the standing leg
        leg('L', 16, 30, -4, 6); arm('L', 20, 30, 62); arm('R', -10, 30, 50)
        if i == 0: leg('R', -30, 82, 30, -4); rot('spine', y=4); rot('pelvis', z=-10)
        elif i == 1: leg('R', -12, 92, 20, -30); J['hip.R'].rotation_euler.z = R(38); rot('spine', x=-10, y=-2); rot('pelvis', z=16)
        elif i == 2: leg('R', 10, 32, 30, -36); J['hip.R'].rotation_euler.z = R(30); rot('spine', x=-12, y=-4); rot('pelvis', z=24)
        else: leg('R', 40, 18, 24, -30); J['hip.R'].rotation_euler.z = R(24); rot('spine', x=-8, y=-8); rot('pelvis', z=28)
        rot('head', y=10); ground(sides=('L',))
    elif anim == 'skill_feint':      # body feint: drop the shoulder left, go right
        arm('L', 0, 46, 34); arm('R', 0, 46, 34)
        if i == 0: leg('L', 12, 34, 0, 5); leg('R', 8, 30, 0, -5); rot('spine', y=12)
        elif i == 1: leg('L', 10, 40, 0, 26); leg('R', 4, 24, 4, -6); rot('spine', x=-18, y=10); rot('chest', z=-12); rot('head', z=20); arm('L', 0, 40, 56)
        elif i == 2: leg('L', -4, 30, 10, 8); leg('R', 10, 40, 0, -28); rot('spine', x=14, y=12); rot('chest', z=12); arm('R', 0, 40, 56)
        else: leg('L', -24, 26, 26, 6); leg('R', 30, 48, 0, -12); rot('spine', x=8, y=18); rot('chest', z=10); arm('L', 30, 80, 14); arm('R', -30, 80, 14)
        rot('head', y=8); ground()
    elif anim == 'def_beaten':       # defender wrong-footed / nutmegged / turning to chase
        if i == 0: leg('L', 20, 40, 0, 30); leg('R', -6, 20, 10, -10); arm('L', 30, 30, 70); arm('R', 10, 40, 30); rot('spine', x=-22, y=10); rot('head', z=-14); ground()
        elif i == 1: leg('L', 10, 36, 0, 28); leg('R', 10, 36, 0, -28); arm('L', 10, 40, 40); arm('R', 10, 40, 40); rot('spine', y=14); rot('head', y=26); ground()
        else:
            J['root'].rotation_euler.z += R(50); leg('L', 24, 40, 0, 6); leg('R', -30, 60, 24, -6); arm('L', 60, 40, 30); arm('R', 20, 40, 30); rot('spine', y=20); rot('head', z=-30); ground(sides=('L',))
    elif anim in ('diveS', 'diveN'):   # GK lateral dive; facing +X, diveS = towards camera (-Y)
        sgn = 1 if anim == 'diveS' else -1
        roll = (42, 84)[i]; hz = (0.62, 0.55)[i]
        leg('L', 8 + 6 * i, (30, 14)[i], 20, 4 + 6 * i); leg('R', 2, (52, 18)[i], 20, -4)
        if i == 0: arm('L', 30, 40, 128); arm('R', 30, 40, 128)
        else: arm('L', 18, 10, 168); arm('R', 18, 10, 168)
        rot('spine', y=4); rot('chest', z=0); rot('head', y=-6, x=-12 * sgn)
        J['root'].rotation_euler = (R(roll * sgn), 0, R(yaw))
        bpy.context.view_layer.update()
        pw = J['pelvis'].matrix_world.translation.copy()
        J['root'].location += Vector((-pw.x, -pw.y, hz - pw.z))
    elif anim[:-1] in GKD_SIDED or anim in ('gkspread', 'gkpar'):
        gk_pose(anim, i, yaw)
    elif anim == 'gk_ready':   # T3: set position, weight on the balls of the feet; i1 = side shuffle / early weight shift
        if i == 0: leg('L', 34, 62, -16, 12); leg('R', 34, 62, -16, 12); arm('L', 38, 52, 34, 10); arm('R', 38, 52, 34, 10); rot('spine', y=22); rot('head', y=-16)
        else: leg('L', 22, 44, -8, 24); leg('R', 36, 66, -14, 2); arm('L', 30, 46, 44, 10); arm('R', 40, 56, 30, 10); rot('spine', y=18, x=8); rot('head', y=-14, x=-6)
        ground()
    elif anim in ('diveHS', 'diveHN', 'diveLS', 'diveLN', 'tipS', 'tipN'):   # T3: high / low / fingertip dives
        sgn = 1 if anim.endswith('S') else -1; kind = anim[:-1]
        if kind == 'diveH': roll = (62, 86)[i]; hz = (1.0, 1.08)[i]
        elif kind == 'diveL': roll = (72, 90)[i]; hz = (0.36, 0.24)[i]
        else: roll = (70, 82)[i]; hz = (1.12, 1.16)[i]
        leg('L', 6 + 4 * i, (18, 8)[i], 24, 6 + 6 * i); leg('R', -4, (34, 12)[i], 24, -2)
        if kind == 'diveH': arm('L', 12, (16, 2)[i], (160, 176)[i]); arm('R', 12, (16, 2)[i], (160, 176)[i])
        elif kind == 'diveL': arm('L', (52, 70)[i], (20, 6)[i], (128, 140)[i]); arm('R', (40, 58)[i], (24, 8)[i], (134, 146)[i])
        else:
            top = 'L' if sgn > 0 else 'R'; low = 'R' if top == 'L' else 'L'
            arm(top, 6, (2, 24)[i], 178, (0, 30)[i]); arm(low, 40, 96, 40)
        rot('spine', y=2); rot('head', y=-8, x=-14 * sgn)
        J['root'].rotation_euler = (R(roll * sgn), 0, R(yaw))
        bpy.context.view_layer.update()
        pw = J['pelvis'].matrix_world.translation.copy()
        J['root'].location += Vector((-pw.x, -pw.y, hz - pw.z))
    elif anim == 'gk_punch':   # T3: take-off with knee drive, then one-fist punch at full stretch
        if i == 0: leg('L', 72, 96, 0, 6); leg('R', -6, 22, 18, -4); arm('R', 104, 112, 22); arm('L', 128, 40, 24); rot('spine', y=-4); rot('head', y=-22); ground(sides=('R',))
        else: leg('L', 64, 86, 10, 6); leg('R', 0, 14, 30, -4); arm('R', 172, 0, 14); arm('L', 132, 30, 30); rot('spine', y=-8); rot('chest', z=-14); rot('head', y=-26); ground(0.28)
    elif anim == 'gk_claim':   # T3: claim a high ball with both hands, knee up for protection
        if i == 0: leg('L', 70, 94, 0, 6); leg('R', -6, 22, 18, -4); arm('L', 150, 44, 22, 20); arm('R', 150, 44, 22, 20); rot('spine', y=-4); rot('head', y=-24); ground(sides=('R',))
        else: leg('L', 66, 90, 10, 6); leg('R', 0, 16, 30, -4); arm('L', 168, 10, 10, 34); arm('R', 168, 10, 10, 34); rot('spine', y=-10); rot('head', y=-30); ground(0.32)
    elif anim == 'gk_smother':  # T3: spring forward, then smother at the attacker's feet (body low, arms gathering)
        if i == 0: leg('L', 46, 84, -6, 8); leg('R', -16, 40, 24, -6); arm('L', 74, 24, 24); arm('R', 74, 24, 24); rot('spine', y=36); rot('head', y=-26); ground()
        else:
            leg('L', 8, 40, 30, 8); leg('R', 18, 56, 30, -8); arm('L', 128, 64, 26, 20); arm('R', 128, 64, 26, 20); rot('head', y=-40); rot('spine', y=-6)
            J['root'].rotation_euler = (R(18), R(80), R(yaw)); bpy.context.view_layer.update()
            pw = J['pelvis'].matrix_world.translation.copy(); J['root'].location += Vector((-pw.x, -pw.y, 0.2 - pw.z))
    elif anim == 'gk_roll':    # T3: underarm roll-out: wind-up low, then release along the turf
        if i == 0: leg('L', 52, 76, -10, 6); leg('R', -22, 48, 26, -6); arm('R', -58, 12, 16); arm('L', 50, 30, 30); rot('spine', y=40); rot('head', y=-26); ground()
        else: leg('L', 58, 84, -10, 6); leg('R', -30, 40, 34, -6); arm('R', 46, 8, 12); arm('L', 20, 30, 40); rot('spine', y=46); rot('head', y=-32); ground()
    elif anim == 'fall':   # prone after a foul; pelvis over the anchor, head towards facing dir
        leg('L', -4, 10, 40, 6); leg('R', 26, 70, 30, -6)
        arm('L', 150, 30, 30); arm('R', 120, 60, 20); rot('head', y=-38, z=12); rot('spine', y=-4)
        J['root'].rotation_euler = (0, R(84), R(yaw))
        bpy.context.view_layer.update()
        pw = J['pelvis'].matrix_world.translation.copy()
        J['root'].location += Vector((-pw.x, -pw.y, 0.135 - pw.z))
    elif anim == 'sit':      # seated fan, pelvis on a 0.45 m seat, forearms on lap
        leg('L', 88, 92, -6, 6); leg('R', 86, 88, -4, -6)
        arm('L', 34 - 4 * i, 64, 14); arm('R', 30 + 4 * i, 60, 14)
        rot('spine', y=6 + 4 * i); rot('chest', y=2, z=-3 + 6 * i); rot('head', y=-4, z=8 - 16 * i)
        J['root'].location.z = 0.47 - 0.95
    elif anim == 'stand':
        leg('L', 4, 6, -2, 5); leg('R', 2 + 2 * i, 6, -2, 5)
        arm('L', 4, 18 + 8 * i, 10); arm('R', 6, 22, 10); rot('chest', z=-6 + 12 * i); rot('head', z=10 - 20 * i, y=-3)
        ground()
    elif anim == 'cheer':    # goal: arms rise, full extension with a hop, fists pumping
        leg('L', 6 + 10 * (i == 1), 10 + 22 * (i == 1), 10 * (i == 1), 6); leg('R', 4 + 10 * (i == 1), 10 + 22 * (i == 1), 10 * (i == 1), -6)
        ab = (95, 165, 150)[i]; el = (70, 8, 40)[i]
        arm('L', 14, el, ab); arm('R', 14, el, ab); rot('spine', y=(-2, -10, -4)[i]); rot('head', y=(-6, -18, -10)[i])
        ground(0.10 if i == 1 else 0.0)
    elif anim == 'scarf':    # scarf stretched overhead, swaying left/right
        sway = (-9, 0, 9)[i]
        leg('L', 4, 8, -2, 6); leg('R', 4, 8, -2, -6)
        arm('L', 10, 16, 158 - sway * 0.8); arm('R', 10, 16, 158 + sway * 0.8)
        rot('spine', x=sway * 0.5); rot('chest', x=sway * 0.6); rot('head', y=-12, x=sway * 0.4)
        ground()
    elif anim == 'clap':
        leg('L', 4, 8, -2, 5); leg('R', 4, 8, -2, -5)
        arm('L', 58, 78, (24, 2)[i], twist=20); arm('R', 58, 78, (24, 2)[i], twist=20); rot('spine', y=4); rot('head', y=-4)
        ground()
    bpy.context.view_layer.update()
    if 'scarf_held' in bpy.data.objects:
        o = bpy.data.objects['scarf_held']; o.hide_render = anim != 'scarf'; SCARF[0] = anim == 'scarf'
        if anim == 'scarf': held_scarf(o)

def place_pelvis(z):
    bpy.context.view_layer.update(); pw = J['pelvis'].matrix_world.translation.copy()
    J['root'].location += Vector((-pw.x, -pw.y, z - pw.z)); bpy.context.view_layer.update()

def post_pose(anim):
    if 'scarf_held' in bpy.data.objects: bpy.data.objects['scarf_held'].hide_render = True

SCARF = [False]
def held_scarf(o):
    """rebuild the stretched-scarf mesh between both hands (world space)"""
    a = J['wrist.L'].matrix_world @ Vector((0.01, 0, -0.08)); b = J['wrist.R'].matrix_world @ Vector((0.01, 0, -0.08))
    bm = bmesh.new(); n = 14; w = 0.10; vs = []
    for k in range(n + 1):
        t = k / n; p = a.lerp(b, t); p.z -= 0.06 * math.sin(math.pi * t) + w / 2
        row = [bm.verts.new(p + Vector((0.012 * sx, 0, w / 2 * sz))) for sx, sz in ((1, 1), (1, -1), (-1, -1), (-1, 1))]; vs.append(row)
    for k in range(n):
        for q in range(4): bm.faces.new((vs[k][q], vs[k][(q + 1) % 4], vs[k + 1][(q + 1) % 4], vs[k + 1][q]))
    for e, idx in ((vs[0], 0), (vs[-1], 0)): bm.faces.new(e)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free(); o.data.update()
    for poly in o.data.polygons: poly.use_smooth = False

DIRS = {'r': 0, 'dr': -45, 'd': -90, 'ur': 45, 'u': 90}; A5 = list(DIRS); S3 = ['r', 'dr', 'ur']
ANIMS = [('run', 8, A5), ('idle', 2, A5), ('dribble', 4, A5), ('fall', 1, A5),
         ('pass', 3, A5), ('shot', 4, A5), ('header', 3, A5), ('tackle', 2, A5), ('slide', 2, A5),
         ('stumble', 2, A5), ('getup', 2, A5), ('celeb', 2, A5), ('kneeslide', 1, A5), ('throwin', 2, ['d', 'u']),
         ('gkcatch', 2, ['r', 'dr', 'ur']), ('gkthrow', 2, ['r', 'dr', 'ur']), ('diveS', 2, ['r']), ('diveN', 2, ['r']),
         ('skill_stepover', 5, S3), ('skill_roulette', 6, S3), ('skill_elastico', 4, S3), ('skill_nutmeg', 4, S3), ('skill_heel', 4, S3),
         ('skill_rabona', 4, S3), ('skill_feint', 4, S3), ('def_beaten', 3, A5),
         ('gk_ready', 2, A5), ('diveHS', 2, ['r']), ('diveHN', 2, ['r']), ('diveLS', 2, ['r']), ('diveLN', 2, ['r']), ('tipS', 2, ['r']), ('tipN', 2, ['r']),
         ('gk_punch', 2, S3), ('gk_claim', 2, S3), ('gk_smother', 2, S3), ('gk_roll', 2, S3)]

if os.environ.get('T3DIVE'):
    ANIMS = [(k + sd, n, A5) for k, n in (('gkdM', 6), ('gkdL', 6), ('gkdH', 6), ('gktip', 6), ('gkdC', 2), ('gkup', 3), ('gkblk', 3)) for sd in 'LR'] + [('gkspread', 3, A5), ('gkpar', 2, A5)]
if os.environ.get('T3GKUD'):   # front/back views of the existing keeper actions (behind-goal replay cameras)
    ANIMS = [(a, 2, ['d', 'u']) for a in ('gkcatch', 'gk_punch', 'gk_claim', 'gk_smother')]

def set_visibility(mode):
    """mode 'body': all body parts, no hair. 'hair_x': only that hair visible, body = holdout (occludes)."""
    for o, k in PARTS:
        if mode == 'body':
            o.hide_render = k != 'body'; o.is_holdout = False
        else:
            o.hide_render = not (k == 'body' or k == mode); o.is_holdout = (k == 'body')
        if o.name == 'scarf_held': o.hide_render = not SCARF[0]

def head_border():
    bpy.context.view_layer.update()
    hp = J['head'].matrix_world @ Vector((0, 0, 0.14))
    c = world_to_camera_view(sc, co, hp); r = 0.56 / (RES[0] / PPM)
    sc.render.use_border = True; sc.render.use_crop_to_border = False
    sc.render.border_min_x = max(0, c.x - r); sc.render.border_max_x = min(1, c.x + r)
    sc.render.border_min_y = max(0, c.y - r * 1.25); sc.render.border_max_y = min(1, c.y + r)

def render_exr(path):
    im = sc.render.image_settings; im.media_type = 'MULTI_LAYER_IMAGE'; im.file_format = 'OPEN_EXR_MULTILAYER'; im.exr_codec = 'NONE'; im.color_depth = '32'
    sc.render.filepath = path; bpy.ops.render.render(write_still=True); return exr.read(path)

def chan(d, name):
    for k, v in d.items():
        if k.endswith('.' + name) or k.endswith('.' + name + '.X') or k.endswith(name):
            return v
    raise KeyError(name)

def grab_combined(d):
    g = lambda c: [v for k, v in d.items() if k.startswith('ViewLayer.Combined') and k.endswith('.' + c)][0]
    r, gg, b, a = g('R'), g('G'), g('B'), g('A')
    return (0.2126 * r + 0.7152 * gg + 0.0722 * b), a

if MODE == 'fan':
    ELEV = R(40); PPM = 32.0; RES = (48, 64); ANCHOR = (24, 56)     # 1x: 16 px/m, 24x32 cells
    cam.ortho_scale = RES[0] / PPM
    fwd = Vector((0, math.cos(ELEV), -math.sin(ELEV))); up = Vector((0, math.sin(ELEV), math.cos(ELEV)))
    centre = up * ((ANCHOR[1] - RES[1] / 2) / PPM) + Vector((-(ANCHOR[0] - RES[0] / 2) / PPM, 0, 0))
    co.location = centre - fwd * 12; co.rotation_euler = Euler((math.pi / 2 - ELEV, 0, 0))
    sc.render.resolution_x, sc.render.resolution_y = RES; sc.cycles.samples = 48
    DIRS = {'d': -90, 'u': 90}
    ANIMS = [('sit', 2, ['d', 'u']), ('stand', 2, ['d', 'u']), ('cheer', 3, ['d', 'u']), ('scarf', 3, ['d', 'u']), ('clap', 2, ['d', 'u'])]
    loft('neckscarf', 'trim', 'chest', [(0.225, 0.092, 0.110, 0.0, 0), (0.262, 0.078, 0.092, 0.006, 0), (0.29, 0.066, 0.074, 0.012, 0)], caps=(False, False))
    loft('scarf_tail', 'trim', 'chest', [(0.24, 0.016, 0.045, 0.128, 0.05), (0.10, 0.012, 0.042, 0.130, 0.06), (0.0, 0.012, 0.040, 0.128, 0.07)])
    me = bpy.data.meshes.new('scarf_held'); sh = bpy.data.objects.new('scarf_held', me); sc.collection.objects.link(sh); sh.data.materials.append(M['trim']); PARTS.append((sh, 'body'))
    MODE = 'full'
if MODE == 'test':
    import numpy as np
    for k, c in PREVIEW.items():
        M[k].node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (*c, 1)
    sc.cycles.samples = 16
    im = sc.render.image_settings; im.media_type = 'IMAGE'; im.file_format = 'PNG'; im.color_mode = 'RGBA'
    shots = argv[2].split(',') if len(argv) > 2 else ['run:0:r', 'run:2:r', 'run:4:r', 'run:6:r', 'idle:0:d', 'shot:1:dr', 'diveS:1:r', 'fall:0:dr']
    hair = argv[3] if len(argv) > 3 else 'short'
    for o, k in PARTS:
        o.hide_render = not (k == 'body' or k == 'hair_' + hair); o.is_holdout = False
    for s in shots:
        a, i, d = s.split(':'); pose(a, int(i), DIRS[d])
        sc.render.filepath = f'{OUT}/t_{a}{i}_{d}.png'; bpy.ops.render.render(write_still=True)
    print('TEST DONE')
else:
    import numpy as np
    t0 = time.time(); manifest = []
    for anim, n, dirs in ANIMS:
        if ONLY and anim not in ONLY.split(','): continue
        for d in dirs:
            for i in range(n):
                pose(anim, i, DIRS[d]); key = f'{anim}_{d}_{i}'
                sc.render.use_border = False; set_visibility('body')
                ex = render_exr(f'{OUT}/_b.exr'); lum, a = grab_combined(ex)
                out = {'lum': lum, 'a': a}
                for L in LAYERS: out[L] = chan(ex, L)
                for h in HAIR:
                    set_visibility('hair_' + h); head_border()
                    exh = render_exr(f'{OUT}/_h.exr'); hl, ha = grab_combined(exh)
                    out['hl_' + h] = hl; out['ha_' + h] = ha
                np.savez_compressed(f'{OUT}/{key}.npz', **{k: v.astype(np.float16) for k, v in out.items()})
                manifest.append(key); print('FRAME', key, round(time.time() - t0, 1), flush=True)
    json.dump({'frames': manifest, 'ppm2x': PPM, 'anchor': ANCHOR, 'res': RES, 'elev': 35}, open(f'{OUT}/manifest{"_" + ONLY if ONLY else ""}.json', 'w'))
    print('BAKE DONE', round(time.time() - t0, 1))
