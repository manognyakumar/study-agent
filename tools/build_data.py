"""Merge the raw Figma export (figma-export/chunk_*.json) into js/data.js + css/screens.css + css/tokens.css.
Run from the study-agent folder:  python3 tools/build_data.py
"""
import json, glob, re, os, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EXP = os.path.join(ROOT, 'figma-export')
load = lambda n: json.load(open(os.path.join(EXP, f'chunk_{n}.json')))

screens, css, reactions, svgref, problems = {}, {}, {}, {}, []
for g in 'ABCDE':
    d = load(g)
    for name, s in d['screens'].items(): screens[name] = s
    for k, v in d['css'].items():
        if k in css and css[k] != v: problems.append(f'class collision {k}')
        css[k] = v
    reactions.update(d['reactions'])
    svgref.update(d['svgRef'])
    for f in d['fails']:
        if not f.startswith('svg '): problems.append(f'{g}: {f}')

svgd = load('SVG'); svgs = dict(svgd['svgs']); alias = dict(svgd['alias'])
# icons that could not be exported because they sit in hidden layers -> identical visible twins
alias.update({'vc4o7ew': 'vy6tuif', 'vfsg4uh': 'vy6tuif', 'vc4o7ep': 'vyck49k', 'vfsg4u8': 'vyck49k'})

# chunk A hashed the empty export for two hidden icons into the same key 'v45h'
dash = screens['Dashboard']['html']
dash = dash.replace('data-svg="v45h" data-v="200:112"', 'data-svg="v1n6vajm" data-v="200:112"')
dash = dash.replace('data-svg="v45h"', 'data-svg="vcheck"')
screens['Dashboard']['html'] = dash

def resolve(k):
    seen = 0
    while k in alias and seen < 5: k = alias[k]; seen += 1
    return k

# nav icons (22x22) have their stroke bound to the muted / action colour tokens in Figma
def theme_svg(s):
    if 'width="22"' in s:
        s = s.replace('stroke="#4A5768"', 'style="stroke:var(--c-muted)"').replace('stroke="#1648CE"', 'style="stroke:var(--c-action)"')
    return s.strip()

used = {}
for name, s in screens.items():
    def sub(m):
        k = resolve(m.group(1))
        if k not in svgs: problems.append(f'{name}: missing svg {m.group(1)}')
        used[k] = 1
        return f'data-svg="{k}"'
    s['html'] = re.sub(r'data-svg="(\w+)"', sub, s['html'])
    for t in re.findall(r'data-tap="([^"]+)"', s['html']):
        if t not in reactions: problems.append(f'{name}: tap {t} has no reaction')
    # nested tap targets
    stack = []
for name, s in screens.items():
    h = s['html']
    # detect a <button> opened inside another <button>
    depth = 0
    for m in re.finditer(r'<(/?)button\b', h):
        depth += -1 if m.group(1) else 1
        if depth > 1: problems.append(f'{name}: nested <button>'); break

def walk_actions(acts, where):
    for a in acts:
        if 'go' in a and a['go'] not in screens: problems.append(f'{where}: bad target {a["go"]}')
        if 'if' in a:
            for b in a['if']: walk_actions(b['a'], where)
        if 'other' in a: problems.append(f'{where}: unsupported action {a["other"]}')
for nid, rs in reactions.items():
    for r in rs:
        if r['tr'] != 'ON_CLICK': problems.append(f'{nid}: trigger {r["tr"]}')
        walk_actions(r['a'], nid)

vd = load('VARS')
defaults = {k: v[1] for k, v in vd['vars'].items()}
names = {k: v[0] for k, v in vd['vars'].items()}
for name, s in screens.items():
    for attr in ('data-v', 'data-t', 'data-w', 'data-bg'):
        for v in re.findall(attr + r'="([^"]+)"', s['html']):
            if v not in defaults: problems.append(f'{name}: {attr} unknown var {v}')

# the in-page check icon uses tealInk (#1D5648) and is not bound; keep as exported
out_svgs = {k: theme_svg(svgs[k]) for k in used}

ORDER = ['Dashboard','Academic Health','Course details','First-run dashboard','Plan Hub','Timetable','Project Draft','Reading notes',
         'Add deadlines','Edit detected task','Add manual task','Listening','Document picker','Review task','Edit task',
         'Settings','Link Gmail','Gmail connection error','Review deadline change','Link myCourses','Syllabus picker',
         'Review milestones','Syllabus imported','Edit milestone']
assert set(ORDER) == set(screens), set(screens) ^ set(ORDER)

data = {
    'screens': {n: screens[n]['html'] for n in ORDER},
    'screenIds': {n: screens[n]['id'] for n in ORDER},
    'reactions': reactions, 'svgs': out_svgs, 'defaults': defaults, 'names': names,
}
os.makedirs(os.path.join(ROOT, 'js'), exist_ok=True); os.makedirs(os.path.join(ROOT, 'css'), exist_ok=True)
with open(os.path.join(ROOT, 'js', 'data.js'), 'w') as f:
    f.write('/* Generated from the Figma Hi-fi v2 page by tools/build_data.py. Do not edit by hand. */\n')
    f.write('window.SA_DATA = ' + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ';\n')
with open(os.path.join(ROOT, 'css', 'screens.css'), 'w') as f:
    f.write('/* Generated from Figma by tools/build_data.py. Do not edit by hand. */\n')
    for k in sorted(css): f.write(f'.{k}{{{css[k]}}}\n')
cols = vd['colors']
with open(os.path.join(ROOT, 'css', 'tokens.css'), 'w') as f:
    f.write('/* Study Agent · Color collection (Light / Dark modes), from Figma. */\n:root{\n')
    for n, (l, d) in cols.items(): f.write(f'  --c-{n}:{l};\n')
    f.write('}\n[data-theme="dark"]{\n')
    for n, (l, d) in cols.items(): f.write(f'  --c-{n}:{d};\n')
    f.write('}\n')
print('screens', len(screens), 'classes', len(css), 'reactions', len(reactions), 'svgs', len(out_svgs))
print('PROBLEMS:' if problems else 'no problems'); [print(' -', p) for p in problems]
sys.exit(1 if problems else 0)
