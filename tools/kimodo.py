#!/usr/bin/env python3
"""Turns generated motions (.npz on the SOMA skeleton) into the kimodo.json that extract.mjs reads.

    python3 tools/kimodo.py <folder with .npz files> <motion_codec/config.json>

The second argument is the skeleton description that comes with the generator. The
result, kimodo.json, is written to the folder with the .npz files: per take and frame,
position and quaternion of every joint. Needs numpy.
"""
import glob, json, os, sys
import numpy as np

names = dict(Hips='Hips', Spine='Spine1', Spine1='Spine2', Spine2='Chest', Neck='Neck1', Neck1='Neck2', Head='Head')
for side in ('Left', 'Right'):
    names |= {f'{side}UpLeg': f'{side}Leg', f'{side}Leg': f'{side}Shin', f'{side}Foot': f'{side}Foot',
              f'{side}ToeBase': f'{side}ToeBase', f'{side}Shoulder': f'{side}Shoulder', f'{side}Arm': f'{side}Arm',
              f'{side}ForeArm': f'{side}ForeArm', f'{side}Hand': f'{side}Hand'}


def quaternion(m):
    w, v = np.linalg.eigh(np.array([
        [m[0, 0]-m[1, 1]-m[2, 2], m[0, 1]+m[1, 0], m[0, 2]+m[2, 0], m[2, 1]-m[1, 2]],
        [m[0, 1]+m[1, 0], m[1, 1]-m[0, 0]-m[2, 2], m[1, 2]+m[2, 1], m[0, 2]-m[2, 0]],
        [m[0, 2]+m[2, 0], m[1, 2]+m[2, 1], m[2, 2]-m[0, 0]-m[1, 1], m[1, 0]-m[0, 1]],
        [m[2, 1]-m[1, 2], m[0, 2]-m[2, 0], m[1, 0]-m[0, 1], m[0, 0]+m[1, 1]+m[2, 2]]])/3)
    return v[:, -1].round(6).tolist()


skeleton = json.load(open(sys.argv[2]))['skeleton_data']['output']
at = {k: skeleton['joint_names'].index(v) for k, v in names.items()}
neutral = np.array(skeleton['neutral_joints'])
out = {'rest': {k: neutral[i].tolist()+[0, 0, 0, 1] for k, i in at.items()}, 'takes': {}}
for f in sorted(glob.glob(os.path.join(sys.argv[1], '*.npz'))):
    d = np.load(f, allow_pickle=False)
    p, r = d['posed_joints'], d['global_rot_mats']
    if f.endswith('_loop.npz'):  # Already closed. Three laps let the extractor find the whole stride.
        local = p-p[:, :1]*[1, 0, 1]
        _, b, n = min((np.abs(local[i]-local[i+n]).max(), i, n) for n in range(12, 24) for i in range(len(p)-n))
        lap = (p[b+n, 0]-p[b, 0])*[1, 0, 1]
        p, r = np.concatenate([p[b:b+n]+lap*k for k in range(3)]), np.concatenate([r[b:b+n]]*3)
    out['takes'][os.path.basename(f)[:-4]] = [
        {k: p[t, i].round(5).tolist()+quaternion(r[t, i]) for k, i in at.items()} for t in range(len(p))]
json.dump(out, open(os.path.join(sys.argv[1], 'kimodo.json'), 'w'))
print({k: len(v) for k, v in out['takes'].items()})
