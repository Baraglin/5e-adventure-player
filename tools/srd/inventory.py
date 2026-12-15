"""Reproducible source inventory. Candidates never imply reviewed game records."""
import hashlib, json, pathlib, re
from collections import Counter

def require(test,description):
    if not test:
        raise ValueError(description)
def write(file,obj):
    file.write_text(json.dumps(obj,ensure_ascii=False,separators=(',',':'))+'\n')
def text(line):
    return ' '.join(''.join(s[2] for s in line[4]).split())
def style(line):
    return tuple(max(line[4],key=lambda s:len(s[2]))[:2])
def number(s):
    return int(s.replace(',','').replace('−','-'))

def tables(pages,old):
    levelPage,scorePage=(56,76) if old else (23,6)
    cells=list(map(text,pages[levelPage-1]))
    start=41 if old else 32
    levels=[]
    for n in range(20):
        i=start+3*n
        first,second,bonus=map(number,cells[i:i+3])
        level,xp=(second,first) if old else (first,second)
        require(n+1==level and (not levels or xp>levels[-1]['xp']),'advancement')
        levels.append(dict(level=level,xp=xp,bonus=bonus))
    cells=list(map(text,pages[scorePage-1]))
    cells=cells[43:75] if old else cells[5:21]+cells[23:39]
    scores=[]
    for i in range(0,len(cells),2):
        ends=list(map(number,cells[i].split('–')))
        for score in range(ends[0],ends[-1]+1):
            require(score==len(scores)+1,'ability gap')
            scores.append(number(cells[i+1]))
    require(len(scores)==30,'ability count')
    return dict(levels=levels,scores=scores)

def category(old,page,font,size,name):
    if old and page==358 and name=='Exhaustion': return 'conditionHeading'
    if page==1: return 'legal' if name=='Legal Information' else None
    if not old and page<5: return 'contents' if size>=18 else None
    if size==14.77 or old and font=='Calibri-Bold' and size==12 and (261<=page<=357 or page>=366):
        return 'statblock'
    if old and (font,size)==('Calibri-Bold',12) or not old and (font,size)==('GillSans-SemiBold',10.5):
        return 'tableCaption'
    if old and (font,size)==('Calibri-Bold',10.8) or not old and (font,size)==('GillSans',12):
        return 'statblockSection'
    if not font.startswith('GillSans-SemiBold') or size<12: return None
    if size>18: return 'chapter'
    if size==12 and (207<=page<=253 if old else 209<=page<=253):
        if not (old and page==251 and name not in ('Winged Boots','Wings of Flying')): return 'magicItemHeading'
    if size==12 and (358<=page<=359 if old else '[Condition]' in name): return 'conditionHeading'
    if size==12 and (8<=page<=55 if old else 28<=page<=82): return 'classHeading'
    if 176<=page<=191 and not old: return 'glossaryHeading'
    return 'sectionHeading'

for edition,pin in json.load(open('tools/srd/sources.json')).items():
    old=edition=='2014'
    folder=pathlib.Path('.srd-cache')/pin['sha256']
    pages=json.loads((folder/'layout.json').read_text())['pages']
    records=[]
    spellPages=range(114,195) if old else range(107,176)
    spells=[]
    for page,lines in enumerate(pages,1):
        for index,line in enumerate(lines):
            name=text(line)
            if not name: continue
            font,size=style(line)
            group=category(old,page,font,size,name)
            if page in spellPages and (font=='GillSans-SemiBold' and size==12 or name=='Acid Splash'):
                group='spell'
            if not group: continue
            anchor=f'{page}:{index+1}'
            uid=hashlib.sha256((pin['sha256']+':'+anchor).encode()).hexdigest()[:24]
            rec=dict(id=uid,category=group,name=name,page=page,line=index+1)
            if group=='spell':
                fields={}
                for item in (lines[index+1:]+pages[page][2:26])[:24]:
                    val=text(item)
                    match=re.match('^(Casting Time|Range|Components?|Duration): *(.*)',val)
                    if match:
                        fields['Components' if match[1]=='Component' else match[1]]=match[2]
                        if match[1]=='Duration': break
                    elif fields:
                        fields[next(reversed(fields))]+=' '+val
                rec['fields']=fields
                spells.append(rec)
            records.append(rec)
    # Independent marker count in Poppler output, allowing PDF whitespace.
    raw=(folder/'poppler.txt').read_text().split('\f')
    markers=sum(len(re.findall(r'Casting\s*Time\s*:',raw[n-1])) for n in spellPages)
    require(len(spells)==markers and len({s['name'] for s in spells})==markers,(edition,len(spells),markers))
    for i,rec in enumerate(spells):
        stop=spells[i+1] if i+1<len(spells) else dict(page=spellPages.stop,line=1)
        body=[]
        for n in range(rec['page'],min(stop['page']+1,spellPages.stop)):
            start=rec['line'] if n==rec['page'] else 2
            end=stop['line']-1 if n==stop['page'] else len(pages[n-1])
            body.extend(text(l) for l in pages[n-1][start:end])
        title=body[0].lower()
        match=re.search('[1-9]',title)
        rec['level']=0 if 'cantrip' in title else int(match[0])
        schools=['abjuration','conjuration','divination','enchantment','evocation','illusion','necromancy','transmutation']
        found=[school for school in schools if school in title]
        require(len(found)==1,(edition,rec['name'],title))
        rec['school']=found[0]
        require(sum(t.startswith('Casting Time:') for t in body)==1,rec['name'])
        last=next(j for j,t in enumerate(body) if t.startswith('Duration:'))
        rec['descriptionLines']=body[last+1:]
        require(any(rec['descriptionLines']),rec['name'])
        rec['endBefore']=[stop['page'],stop['line']]
    require(len({r['id'] for r in records})==len(records),'anchor collision')
    for item in records:
        item.update(inventoried=True,normalized=False,indexed=False,mechanics='unclassified',
                    conformance=False,verified=False,handlers=[],dependencies=[],tests=[],finding='review-source-boundary')
    counts=dict(sorted(Counter(r['category'] for r in records).items()))
    write(folder/'inventory.json',dict(edition=edition,source=pin['sha256'],records=records))
    write(folder/'tables.json',tables(pages,old))
    write(folder/'counts.json',counts)
    print(edition,counts,'incomplete spell headers',sum(len(s['fields'])!=4 for s in spells))
