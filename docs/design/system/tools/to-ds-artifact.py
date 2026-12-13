import json, os, shutil, datetime
REPO='/home/user/Dokyeong_Homepage'; OUT='/tmp/claude-0/s/139026289029/scratchpad/ds/project'
os.makedirs(OUT+'/fonts',exist_ok=True)
t=json.load(open(REPO+'/packages/design-tokens/src/tokens.json'))
def get(path):
    d=t
    for p in path.split('.'): d=d[p]
    return d
def res(v):
    if isinstance(v,str) and v.startswith('{') and v.endswith('}'): return res(get(v[1:-1])['$value'])
    return v
def color(v):
    v=res(v)
    if isinstance(v,dict) and 'hex' in v:
        h=v['hex']; a=v.get('alpha')
        return h if a in (None,1) else h+format(round(a*255),'02X')
    return v
def dim(v):
    v=res(v)
    if isinstance(v,dict) and 'value' in v: return f"{v['value']}{v['unit']}"
    return v
def walk(d,path=""):
    out=[]
    for k,v in d.items():
        if k.startswith('$'): continue
        if isinstance(v,dict) and '$value' in v: out.append((path+k,v))
        elif isinstance(v,dict): out+=walk(v,path+k+'.')
    return out
themes=[('instrument-light',t['theme']['instrument']['light']),('instrument-dark',t['theme']['instrument']['dark']),('quest-dark',t['theme']['quest']['dark'])]
names=[]; vals={}; desc={}
for tid,tree in themes:
    for p,v in walk(tree.get('color',{})):
        n=p.replace('.','-')
        if n not in vals: vals[n]={}; names.append(n)
        vals[n][tid]=color(v['$value']); desc.setdefault(n,v.get('$description',''))
ctoks=[]
for n in names:
    v=vals[n]
    if 'instrument-light' not in v:  # quest-only
        q=v['quest-dark']; v={'instrument-light':q,'instrument-dark':q,'quest-dark':q}; d='Quest 전용(공개 홈). '+desc[n]
    else: d=desc[n]
    ctoks.append({'name':n,'value':v,'usage':d or n})
fams={'sans':get('primitive.font.family.sans')['$value'],'mono':get('primitive.font.family.mono')['$value'],'display':get('primitive.font.family.display')['$value']}
q=lambda f: ", ".join(f'"{x}"' if ' ' in x else x for x in f)
groups=[]
for gname,keys in (('Instrument',['display','h1','h2','h3','h4','body','ui','caption','tick','data']),('Quest',['quest-title','quest-heading','quest-menu','quest-label'])):
    st=[]
    for k in keys:
        s=t['typography'][k]; fam=res(s['fontFamily']['$value']); famkey=[a for a,b in fams.items() if b==fam]
        ls=res(s['letterSpacing']['$value']) if 'letterSpacing' in s else 0
        st.append({'name':k,'family':famkey[0] if famkey else 'sans','fontSize':dim(s['fontSize']['$value']),'lineHeight':res(s['lineHeight']['$value']),'fontWeight':res(s['fontWeight']['$value']),'letterSpacing':f"{ls}em"})
    groups.append({'name':gname,'family':'sans' if gname=='Instrument' else 'display','styles':st})
space=[{'name':f'space-{k}','value':dim(v['$value']),'usage':v.get('$description') or f'{k}px — 4px 기준 간격 척도'} for k,v in get('primitive.space').items() if not k.startswith('$')]
radius=[{'name':f'radius-{k}','value':dim(v['$value']),'usage':v.get('$description') or k} for k,v in get('primitive.radius').items() if not k.startswith('$')]
sh=get('theme.instrument.light.shadow.overlay'); sv=sh['$value']
shadow=[{'name':'shadow-overlay','value':f"{dim(sv['offsetX'])} {dim(sv['offsetY'])} {dim(sv['blur'])} {dim(sv['spread'])} {color(sv['color'])}",'usage':'떠 있는 것(다이얼로그·팝오버) 한 단계에만. 카드·버튼에는 그림자 없음.'}]
fonts=[{'family':'Pretendard Variable','file':'fonts/PretendardVariable.woff2','weight':'45 920'},
       {'family':'JetBrains Mono Variable','file':'fonts/JetBrainsMono-wght.woff2','weight':'100 800'},
       {'family':'Barlow Condensed','file':'fonts/BarlowCondensed-600.woff2','weight':'600'},
       {'family':'Barlow Condensed','file':'fonts/BarlowCondensed-700.woff2','weight':'700'}]
tok={'name':'Dokyeong Design System','version':1,
 'color':{'themes':[{'id':'instrument-light','name':'Instrument · Light'},{'id':'instrument-dark','name':'Instrument · Dark'},{'id':'quest-dark','name':'Quest · Night'}],'tokens':ctoks},
 'type':{'fonts':fonts,'families':{'sans':q(fams['sans']),'mono':q(fams['mono']),'display':q(fams['display'])},'groups':groups},
 'spacing':{'tokens':space},'radius':{'tokens':radius},'shadow':{'tokens':shadow},
 'meta':{'source':'repo:packages/design-tokens/src/tokens.json (W3C DTCG, v1.0.0) — 이 시각 레퍼런스는 저장소 원천에서 변환. 값 변경은 저장소에서.'}}
json.dump(tok,open(OUT+'/tokens.json','w'),ensure_ascii=False,indent=1)
R='/tmp/claude-0/s/139026289029/scratchpad/render'
shutil.copy(R+'/PretendardVariable.woff2',OUT+'/fonts/PretendardVariable.woff2')
shutil.copy(R+'/node_modules/@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2',OUT+'/fonts/JetBrainsMono-wght.woff2')
shutil.copy(R+'/node_modules/@fontsource/barlow-condensed/files/barlow-condensed-latin-600-normal.woff2',OUT+'/fonts/BarlowCondensed-600.woff2')
shutil.copy(R+'/node_modules/@fontsource/barlow-condensed/files/barlow-condensed-latin-700-normal.woff2',OUT+'/fonts/BarlowCondensed-700.woff2')
for sec,src in (('Themes.md','THEMES.md'),('Foundations.md','FOUNDATIONS.md'),('Components.md','COMPONENTS.md'),('Quest.md','QUEST.md'),('Accessibility.md','ACCESSIBILITY.md'),('Governance.md','GOVERNANCE.md'),('Changelog.md','CHANGELOG.md')):
    shutil.copy(f'{REPO}/docs/design/system/{src}',f'{OUT}/{sec}')
print(len(ctoks),'colors',sum(len(g['styles']) for g in groups),'styles',len(space),'space',len(radius),'radius')
print([c['name'] for c in ctoks])
