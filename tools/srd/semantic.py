"""Edition-local semantic extraction over cached layout and independent Poppler text."""
import hashlib
import json
import re
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

def check(ok, *info):
    if not ok:
        raise ValueError(info)

def compact(text):
    return ' '.join(text.split())

def letters(text):
    return ''.join(c for c in unicodedata.normalize('NFKC',text.replace('ʼ','’')) if c.isalnum())

def text(line):
    return compact(''.join(s[2] for s in line[4]))

def style(line):
    return tuple(max(line[4],key=lambda s:len(s[2]))[:2])

def lead(line):
    return next((span for span in line[4] if span[2].strip()),line[4][0])

def digest(data):
    return hashlib.sha256(data).hexdigest()

def encode(data):
    return json.dumps(data,ensure_ascii=False,separators=(',',':'),sort_keys=True).encode()

def save(path,data):
    path.write_bytes(encode(data))

# Source-column transcription only. Cell values come from the PDF.
COLUMNS={
    '2014':[
        'features rages rageDamage','features cantrips known slots9','features cantrips slots9',
        'features cantrips slots9','features','martialArts ki movement features',
        'features slots5','features known slots5','sneakAttack features',
        'sorcery features cantrips known slots9','features cantrips known pact slotLevel invocations',
        'features cantrips slots9'],
    '2024':[
        'features rages rageDamage mastery','features bardicDie cantrips prepared slots9',
        'features channelDivinity cantrips prepared slots9','features wildShape cantrips prepared slots9',
        'features secondWind mastery','features martialArts focus movement',
        'features channelDivinity prepared slots5','features favoredEnemy prepared slots5',
        'features sneakAttack','features sorcery cantrips prepared slots9',
        'features invocations cantrips prepared pact slotLevel','features cantrips prepared slots9']
}

class Source:
    def __init__(self,edition,pin):
        self.edition=edition
        self.pin=pin
        self.old=edition=='2014'
        self.folder=Path('.srd-cache')/pin['sha256']
        def cached(name):
            blob=(self.folder/name).read_bytes()
            check(digest(blob)==pin[name],edition,name)
            return blob
        pages=json.loads(cached('layout.json'))['pages']
        self.raw=cached('poppler.txt').decode().split('\f')[:-1]
        check(len(self.raw)==len(pages)==pin['pages'],'page count')
        self.lines=[]
        self.locations=[]
        self.starts={}
        self.rawBody=[]
        for n,(page,raw) in enumerate(zip(pages,self.raw),1):
            check(letters(''.join(map(text,page)))==letters(raw),'ordered text',n)
            header='System Reference Document '+pin['revision']
            check({text(l) for l in page[:2]}=={header,str(n)},'running headers',n)
            self.starts[n]=len(self.lines)
            self.rawBody.append(compact(raw).removeprefix(' '.join(map(text,page[:2]))))
            for j,line in enumerate(page[2:],3):
                self.locations.append([n,j])
                self.lines.append(line)
        self.starts[len(pages)+1]=len(self.lines)
        self.rawText=compact(' '.join(self.rawBody))
        self.words=list(map(text,self.lines))
        self.anchors={}
        self.records=[]
        for row in json.loads((self.folder/'inventory.json').read_text())['records']:
            i=self.starts[row['page']]+row['line']-3
            check(self.words[i]==row['name'],'anchor',i)
            self.anchors[i]=row
        self.counts={}
        self.issues=[]

    def uid(self,i):
        n,j=self.locations[i]
        return digest(f"{self.pin['sha256']}:{n}:{j}".encode())[:24]

    def record(self,i,end,category,name=None,**data):
        check(i<end<=len(self.lines),'span',i,end)
        row=dict(id=self.uid(i),category=category,name=name or self.words[i],
                 span=[i,end],location=self.locations[i],data=data)
        self.records.append(row)
        return row

    def progression(self):
        starts=[8,11,15,19,24,26,30,35,39,42,46,52] if self.old else [28,31,36,41,47,49,53,57,61,64,70,77]
        ends=starts[1:]+[56 if self.old else 83]
        for n,end,columns in zip(starts,ends,COLUMNS[self.edition],strict=True):
            # A class heading is the largest heading within its span, excluding "Classes".
            loc=next(i for i in range(self.starts[n],self.starts[n+1])
                     if style(self.lines[i])[1]==(25.92 if self.old else 18))
            name=self.words[loc]
            owner=self.record(loc,self.starts[end],'class',levels=[])
            pattern=r'(\d+)(?:st|nd|rd|th)' if self.old else r'(\d+)'
            found=[]
            for i in range(loc,self.starts[end]-1):
                m=re.fullmatch(pattern,self.words[i])
                if m and (self.old or self.lines[i][0]<170) and int(m[1])==len(found)+1 and re.fullmatch(r'\+[2-6]',self.words[i+1]):
                    found.append(i)
            check(len(found)==20,name,len(found))
            headers=columns.split()
            feature=headers.index('features')
            trailing=int(headers[-1][-1]) if headers[-1].startswith('slots') else 0
            for level,i in enumerate(found,1):
                j=i+2
                while j<self.starts[self.locations[i][0]+1] and style(self.lines[j])[1]<=9.5:
                    if level<20 and j==found[level]:break
                    j+=1
                cells=[self.words[k] for k in sorted(range(i+2,j),key=lambda k:round(self.lines[k][0]))]
                if self.old and n==8 and level==11: cells.insert(1,cells.pop())  # continuation atop column two
                if trailing:
                    slots=cells[-trailing:]
                    cells=cells[:-trailing]+[slots]
                extra=len(cells)-len(headers)
                check(extra>=0,'short row',name,level,cells)
                cells[feature:feature+extra+1]=[compact(' '.join(cells[feature:feature+extra+1]))]
                fields=dict(zip(headers,cells,strict=True))
                for k,v in fields.items():
                    if k=='features':continue
                    for part in v if isinstance(v,list) else [v]:
                        check(re.fullmatch(r'(?:[+]?\d+(?:st|nd|rd|th| ft\.)?|[0-9]*[dD]\d+|—|̶|Unlimited)',part),
                              'unexpected cell',name,level,k,part)
                bonus=int(self.words[i+1])
                check(bonus==2+(level-1)//4,'bonus',name,level)
                row=self.record(i,j,'classLevel',f'{name} {level}',parent=owner['id'],
                                level=level,proficiency=bonus,**fields)
                owner['data']['levels'].append(row['id'])
        self.counts['classLevel']=len(starts)*20

    def spells(self):
        rows=[(i,r)for i,r in self.anchors.items() if r['category']=='spell']
        area=range(114,195) if self.old else range(107,176)
        independent=list(re.finditer(r'Casting\s+Time\s*:',compact(' '.join(self.rawBody[n-1] for n in area))))
        check(len(rows)==len(independent),'spell count')
        for (i,r),marker in zip(rows,independent,strict=True):
            desc=r['fields']
            check(len(desc)==4 and all(desc.values()),'spell fields',r['name'])
            header=' '.join(self.words[i+1:next(j for j in range(i+2,i+7) if self.words[j].startswith('Casting Time:'))])
            check(letters(marker.string[max(0,marker.start()-200):marker.start()]).endswith(
                letters(self.words[i]+header)),'spell anchor',r['name'])
            endPage,endLine=r['endBefore']
            end=self.starts[endPage]+max(0,endLine-3)
            components=desc['Components']
            self.record(i,end,'spell',level=r['level'],school=r['school'],
                        heading=header,casting=desc['Casting Time'],range=desc['Range'],
                        components=components,duration=desc['Duration'],
                        description=next(j for j in range(i,end) if self.words[j].startswith('Duration:'))+1)
        self.counts['spell']=len(independent)

    def magic_items(self):
        pattern=r'(?:Wondrous [iI]tem,|Weapon \(|Armor \(|(?:Rod|Ring|Potion|Staff|Wand|Scroll),)'
        low=207 if self.old else 209
        raw=re.sub(r'[ \t\r\xa0]+',' ','\n'.join(self.raw[low-1:253]))
        markers=list(re.finditer('^'+pattern,raw,re.M))
        headers=[]
        for i in range(self.starts[low],self.starts[254]):
            if not re.match(pattern,self.words[i]):continue
            if 'Italic' not in style(self.lines[i])[0]:continue
            j=i-1
            while j>0 and style(self.lines[j-1])==('GillSans-SemiBold',12): j-=1
            check(style(self.lines[j])==('GillSans-SemiBold',12),'item title',self.locations[i])
            k=i+1
            while style(self.lines[k])==style(self.lines[i]):k+=1
            headers.append((j,i,k))
        check(len(markers)==len(headers),'item descriptors',len(markers),len(headers))
        for index,((j,i,k),marker) in enumerate(zip(headers,markers,strict=True)):
            name=' '.join(self.words[j:i])
            check(letters(raw[max(0,marker.start()-200):marker.start()]).endswith(letters(name)),name)
            end=headers[index+1][0] if index+1<len(headers) else self.starts[254]
            if self.old and name=='Wings of Flying':
                end=self.words.index('Sentient Magic Items',k,end)
            if not self.old and name=='Armor of Resistance':
                end=self.words.index('Apparatus of the Crab Levers',k,end)
            label=' '.join(self.words[i:k])
            item=self.record(j,end,'magicItem',name,classification=label,description=k,
                        itemType=label.split(',')[0].split(' (')[0],
                        attunementMention='attunement' in label.lower())
            if name in ('Armor of Resistance','Ring of Resistance','Potion of Resistance'):
                ring=name=='Ring of Resistance'
                width=3 if ring else 2
                refs={}
                for start in range(end-10*width,end,width):
                    roll=int(self.words[start])
                    damage=self.words[start+1]
                    gem=self.words[start+2] if ring else None
                    row=self.record(start,start+width,'resistanceOption',damage,parent=item['id'],
                                    roll=roll,gem=gem)
                    refs[roll]=row['id']
                check(sorted(refs)==list(range(1,11)),name)
                item['data']['options']=[refs[n] for n in range(1,11)]
        self.counts['magicItem']=len(markers)

    def creatures(self):
        # A stat block has its own typography and a separate size/type line.
        major=('Calibri-Bold',12) if self.old else ('GillSans-SemiBold',14.77)
        minor=('Calibri-Italic',9.84) if self.old else ('Optima-Italic',9)
        starts=[i for i in range(len(self.lines)-1)
                if style(self.lines[i])==major and style(self.lines[i+1])==minor]
        pattern=r'Armor Class \d+.{0,65}?Hit Points ' if self.old else r'\bAC \d+ .{0,65}?\bHP '
        markers=list(re.finditer(pattern,self.rawText))
        check(len(starts)==len(markers),'stat marker',len(starts),len(markers))
        for start,marker in zip(starts,markers,strict=True):
            i=start+2
            while style(self.lines[i])==minor:i+=1
            name=self.words[start]
            check(letters(self.rawText[max(0,marker.start()-240):marker.start()]).endswith(
                letters(''.join(self.words[start:i]))),'stat title',name)
            end=i
            while end<len(self.lines):
                f,z=style(self.lines[end])
                if self.words[end] and ((f,z)==major or f.startswith('Cambria') or f.startswith('GillSans-SemiBold') and z>=10.5): break
                end+=1
            body=self.words[i:end]
            header=' '.join(body)
            defense=re.match(r'(?:Armor Class|AC) (.+?) (?:Initiative (.+?) )?(?:Hit Points|HP) (.+?) Speed (.+?) (?:STR |MOD SAVE)',compact(header))
            check(defense,'stat defense',name,header[:120])
            armor,initiative,hp,speed=defense.groups()
            scores={}
            values=compact(header).replace('−','-')
            abilities=['Str','Dex','Con','Int','Wis','Cha']
            if self.old:
                matches=re.findall(r'(\d+) \(([+\-]\d+)\)',values.split('CHA ',1)[1])[:6]
                for key,(score,mod) in zip(abilities,matches,strict=True):
                    scores[key]=dict(score=int(score),modifier=int(mod))
            else:
                for key,score,mod,save in re.findall(r'\b(Str|Dex|Con|Int|Wis|Cha) (\d+) ([+\-]\d+) ([+\-]?\d+)',values):
                    if save.isdigit():self.issues.append(['unsigned-save',self.locations[start],key,save])
                    scores[key]=dict(score=int(score),modifier=int(mod),save=int(save) if not save.isdigit() else save)
            check(list(scores)==abilities,'scores',name,values[:230])
            for key,fields in scores.items():
                if fields['modifier']!=(fields['score']-10)//2:
                    self.issues.append(['printed-modifier',self.locations[start],key])
            data=self.record(start,end,'statblock',identity=' '.join(self.words[start+1:i]),
                             armor=armor,initiative=initiative,hitPoints=hp,speed=speed,abilities=scores,
                             parts=[])
            section='Traits'
            pieces=[]
            for j in range(i,end):
                if self.words[j] in ['Actions','Traits','Bonus Actions','Reactions','Legendary Actions']:
                    section=self.words[j]
                    continue
                spans=self.lines[j][4]
                initial=next((x for x in spans if x[2].strip()),spans[0])
                font=initial[0]
                if not font.startswith(('Calibri','Optima','ScalaSans')): continue
                if 'BoldItalic' not in font and not (self.old and font=='Calibri-Bold' and
                    (section=='Legendary Actions' or self.words[j].startswith('Petrifying Gaze.'))):continue
                if not re.match(r'[A-Z]',self.words[j]):continue
                first=compact(' '.join(self.words[j:min(end,j+3)]))
                m=re.match(r'^(.{1,100}?)\.(?: |$)',first)
                if m:pieces.append((j,section,m[1]))
                else:self.issues.append(['unnamed-part',self.locations[j]])
            for ix,(j,section,title) in enumerate(pieces):
                stop=pieces[ix+1][0] if ix+1<len(pieces) else end
                if 'Legendary Actions' in self.words[j:stop]:
                    boundary=self.words.index('Legendary Actions',j,stop)
                    intro=' '.join(self.words[boundary+1:stop])
                    pattern=(r'The .+ can take (\d+) legendary actions, choosing from the options below\. Only one legendary action option can be used at a time and only at the end of another creature’s turn\. The .+ regains spent legendary actions at the start of its turn\.' if self.old else
                             r'Legendary Action Uses: (\d+)(?: \((\d+) in Lair\))?\. Immediately after another creature’s turn, the .+ can expend a use to take one of the following actions\. The .+ regains all expended uses at the start of each of its turns\.')
                    budget=re.fullmatch(pattern,intro)
                    check(budget,'legendary',intro)
                    daily=int(budget[1])
                    self.record(boundary,stop,'legendaryBudget',parent=data['id'],uses=daily,
                                lair=int(budget[2]) if not self.old and budget[2] else daily)
                    stop=boundary
                while self.words[stop-1] in ('Actions','Bonus Actions','Reactions','Legendary Actions'):stop-=1
                part=self.record(j,stop,'creaturePart',title,parent=data['id'],section=section)
                data['data']['parts'].append(part['id'])
                # Bold subchoices belong to their enclosing action or trait, not the action menu.
                options=[]
                for x in range(j+1,stop):
                    font=lead(self.lines[x])[0]
                    if font not in ('Optima-Bold','Calibri-Bold') and not (
                        font=='Calibri-Italic' and self.words[x].startswith(('Forbiddance.','Sunlight Hypersensitivity.'))):continue
                    match=re.match(r'^([A-Z][A-Za-z ]{1,40})\. ',self.words[x])
                    if match:options.append((x,match[1]))
                for index,(x,label) in enumerate(options):
                    last=options[index+1][0] if index+1<len(options) else stop
                    self.record(x,last,'creatureOption',label,parent=part['id'])
        self.counts['statblock']=len(markers)

    def options(self):
        w=self.words
        def add_group(names,category,low,high,stop):
            bounds=[i for i in self.anchors if low<=self.locations[i][0]<=high and w[i] in names]
            check([w[i] for i in bounds]==names,category,[w[i] for i in bounds])
            for i,end in zip(bounds,bounds[1:]+[stop],strict=True):
                self.record(i,end,category)
        classes=[r for r in self.records if r['category']=='class']
        legacy=['Path of the Berserker','College of Lore','Life Domain','Circle of the Land',
                'Champion','Way of the Open Hand','Oath of Devotion','Hunter','Thief',
                'Draconic Bloodline','The Fiend','School of Evocation']
        for k,r in enumerate(classes):
            start,end=r['span']
            if k+1<len(classes):
                end=classes[k+1]['span'][0]
                r['span'][1]=end
            sub=next(i for i in range(start,end) if i in self.anchors and
                     (w[i]==legacy[k] if self.old else w[i].startswith(r['name']+' Subclass:')))
            j=sub+1
            if not self.old and style(self.lines[j])==style(self.lines[sub]): j+=1
            title=compact(' '.join(w[sub:j]).split(':')[-1])
            subclass=self.record(sub,end,'subclass',title,parent=r['id'])
            r['data']['subclass']=subclass['id']
            if not self.old:
                for i in range(start,end):
                    match=re.match(r'Level (\d+): (.+)',w[i])
                    if not match or i not in self.anchors:continue
                    stop=next((x for x in range(i+1,end)if x in self.anchors and
                               style(self.lines[x])[1]>=12),end)
                    self.record(i,stop,'levelFeature',match[2],level=int(match[1]),
                                parent=(subclass if i>=sub else r)['id'])
        if self.old:
            add_group(['Dwarf','Elf','Halfling','Human','Dragonborn','Gnome','Half-Elf','Half-Orc','Tiefling'],
                      'race',3,7,self.starts[8])
            add_group(['Acolyte'],'background',60,61,self.starts[62])
            add_group(['Grappler'],'feat',75,75,self.starts[76])
        else:
            add_group(['Acolyte','Criminal','Sage','Soldier'],'background',83,83,
                      w.index('Character Species',self.starts[83]))
            add_group(['Dragonborn','Dwarf','Elf','Gnome','Goliath','Halfling','Human','Orc','Tiefling'],
                      'species',84,86,self.starts[87])
            feats=[i for i in self.anchors if 87<=self.locations[i][0]<=88 and style(self.lines[i])[1]==12]
            for i in feats:
                j=next((j for j in range(i+1,self.starts[89]) if j in self.anchors),self.starts[89])
                self.record(i,j,'feat',prerequisite=w[i+1])
        for i,r in self.anchors.items():
            if r['category']=='conditionHeading':
                stop=next((j for j in range(i+1,len(w)) if j in self.anchors and
                           (self.anchors[j]['category']=='conditionHeading' if self.old else
                            style(self.lines[j])[1]>=12)),self.starts[360] if self.old else self.starts[192])
                self.record(i,stop,'condition',w[i].split(' [')[0])

    def spell_lists(self):
        w=self.words
        spells={letters(r['name']).lower():r for r in self.records if r['category']=='spell'}
        schools={r['data']['school']for r in spells.values()}
        classes={r['name']:r for r in self.records if r['category']=='class'}
        active=None
        grouped=defaultdict(set)
        for i in (range(self.starts[105]+1,self.starts[114])if self.old else
                  range(self.starts[28],self.starts[83])):
            if self.old:
                if i in self.anchors:
                    if w[i].endswith(' Spells'):
                        active=w[i].split()[0]
                    else:level=int(re.search(r'\d',w[i])[0])
                    continue
            else:
                marker=re.search(r'Level (\d) (\w+) Spells',w[i])
                if marker:
                    level=int(marker[1])
                    active=marker[2]
                    continue
                if w[i+1].lower() not in schools or len(w[i])<2:continue
            rec=spells.get(letters(w[i]).lower())
            check(rec and active in classes,'spell name',self.locations[i],w[i])
            if rec['data']['level']!=level:self.issues.append(['list-level',self.locations[i],level])
            if not self.old and w[i+1].lower()!=rec['data']['school']:
                self.issues.append(['list-school',self.locations[i],w[i+1],rec['name'],rec['data']['school']])
            owner=classes[active]
            check(rec['id'] not in grouped[active],'duplicate spell',w[i],active)
            grouped[active].add(rec['id'])
            self.record(i,i+(1 if self.old else 3),'spellListRow',parent=owner['id'],
                        spell=rec['id'],level=level,special=None if self.old else w[i+2])
        for record in spells.values():
            listed=sorted(c for c,ids in grouped.items() if record['id'] in ids)
            record['data']['lists']=[classes[c]['id'] for c in listed]
            if not self.old:
                header=record['data']['heading']
                stated=sorted(set(re.findall(r'\b(?:'+'|'.join(classes)+r')\b',header)))
                if listed!=stated:self.issues.append(['class-lists',record['name'],listed,stated])
            if not listed:self.issues.append(['no-class-list',record['name']])

    def tables(self):
        w=self.words
        def slot(x):
            if x in ('—','̶'):return 0
            check(x in ('1','2','3','4'),'invalid slot count',x)
            return int(x)
        start=w.index('Multiclass Spellcaster:')+(4 if self.old else 12)
        slots={}
        for level in range(1,21):
            a=start+10*(level-1)
            check(int(re.match(r'\d+',w[a])[0])==level,'slot level')
            slots[level]=[slot(t) for t in w[a+1:a+10]]
            self.record(a,a+10,'multiclassSlots',str(level),level=level,slots=slots[level])
        for r in self.records:
            if r['category']!='classLevel':continue
            fields=r['data']
            if 'slots9' in fields:
                fields['slots9']=list(map(slot,fields['slots9']))
                check(fields['slots9']==slots[fields['level']],'independent progression',r['name'])
            if 'slots5' in fields:fields['slots5']=list(map(slot,fields['slots5']))
        abilities={'Strength','Dexterity','Intelligence','Wisdom','Charisma'}
        if self.old:
            for i in range(self.starts[78]+18,self.starts[78]+41):
                if w[i] in abilities:ability=w[i]
                else:
                    check(w[i].startswith('• '),'skill',w[i])
                    self.record(i,i+1,'skill',w[i][2:],ability=ability)
        else:
            start=w.index('Skills',self.starts[9])+4
            for i in range(start,start+54,3):
                check(w[i+1] in abilities,'skill',w[i])
                self.record(i,i+3,'skill',ability=w[i+1],example=w[i+2])
        equipment={'Weapons':'weapon','Armor':'armor','Adventuring Gear':'gear','Tools':'tool'}
        for i,r in self.anchors.items():
            if r['category']!='tableCaption' or style(self.lines[i+1])[1]>=9.7:continue
            j=i+1
            while j<len(w) and style(self.lines[j])[1]<=9.6:j+=1
            rows=[]
            for k in range(i+1,j):
                if not rows or abs(self.lines[rows[-1][0]][1]-self.lines[k][1])>2:
                    rows.append([])
                rows[-1].append(k)
            name=w[i]
            title=i
            if name=='Spell Slots per Spell Level' and w[i-1]=='Multiclass Spellcaster:':
                title=i-1
                name=w[title]+' '+name
            table=self.record(title,j,'table',name,bands=[row[0] for row in rows])
            if name not in equipment:continue
            labels=[w[x]for x in rows[0]]
            section=None
            loc=1
            while loc<len(rows):
                cells=rows[loc]
                loc+=1
                if len(cells)==1:
                    section=w[cells[0]]
                    continue
                values=[w[k]for k in cells]
                if not self.old and name=='Weapons' and len(cells)==3:
                    check([len(v)for v in rows[loc:loc+2]]==[1,3],'wrapped record')
                    values[-1]+=' '+w[rows[loc][0]]
                    values.extend(w[k]for k in rows[loc+1])
                    loc+=2
                if values==labels:continue
                check(len(values)==len(labels),'column count',name,values)
                self.record(cells[0],rows[loc-1][-1]+1,equipment[name],parent=table['id'],
                            group=section,columns=dict(zip(labels[1:],values[1:],strict=True)))
        if not self.old:
            for i in self.anchors:
                if self.starts[93]<=i<w.index('Adventuring Gear',self.starts[94]) and style(self.lines[i])[1]==12:
                    end=next(j for j in range(i+1,len(w))if j in self.anchors)
                    self.record(i,end,'tool',w[i].split(' (')[0],heading=w[i])

    def sections(self):
        # Register headings separately from their children. Never use PDF line order as a rule.
        w=self.words
        used={r['span'][0] for r in self.records}
        covered=set()
        for row in self.records:
            a,b=row['span']
            if row['category'] in ('statblock','magicItem','table','spell','subclass'):
                if row['category']=='subclass':
                    if not self.old and style(self.lines[a+1])==style(self.lines[a]):covered.add(a+1)
                elif row['category']=='magicItem':
                    covered.update(range(a,row['data']['description']))
                elif row['category']=='spell':
                    covered.update(range(a,row['data']['description']))
                elif row['category']=='statblock':
                    covered.update(range(a,b))
                elif row['category']=='table':
                    covered.add(a+1)
        classes=[r for r in self.records if r['category']=='class']
        for i,r in self.anchors.items():
            if i in used or i in covered:continue
            category={'chapter':'chapter','legal':'legal','contents':'contents',
                      'glossaryHeading':'glossary','classHeading':'classSection'}.get(r['category'],'section')
            if self.old and any(a['span'][0]<i<a['span'][1] for a in classes):
                category='classSection'
            size=style(self.lines[i])[1]
            last=i
            while last+1 in self.anchors and style(self.lines[last+1])==style(self.lines[i]) and (
                    size>18 or w[last].endswith((' and','30 GP;'))):
                last+=1
                covered.add(last)
            end=next((k for k in range(last+1,len(w)) if k in self.anchors and
                      style(self.lines[k])[1]>=size),len(w))
            self.record(i,end,category,' '.join(w[i:last+1]))
            used.add(i)
        # Keep the intentional blank and TOC explicitly separate from legal prose.
        if self.old:
            self.record(self.starts[2],self.starts[3],'frontMatter')
            self.record(self.starts[3],self.starts[3]+2,'frontMatter','Errata contact')
            next(r for r in self.records if r['category']=='legal')['span'][1]=self.starts[2]
        else:
            next(r for r in self.records if r['category']=='legal')['span'][1]=self.starts[2]
            index=next(r for r in self.records if r['name']=='Index of Stat Blocks')
            index['span'][1]=self.starts[5]
            named={letters(r['name']).casefold():r for r in self.records
                   if r['category']=='statblock' and r['location'][0]>=258}
            targets=[]
            for item in w[index['span'][0]+2:self.starts[5]]:
                target=named.pop(letters(item[:-3]).casefold())
                check(target['location'][0]==int(item[-3:]),'index mismatch',item)
                targets.append(target['id'])
            check(not named,'unindexed statblock',named.keys())
            index['data']['statblocks']=targets
        for i,line in enumerate(self.lines):
            if style(line)!=(('GillSans-SemiBold',10.8) if self.old else ('GillSans-Bold-SC700',7.7)):continue
            if i in used:continue
            stop=i+1
            while stop<len(w) and style(self.lines[stop])[1]<=(8.88 if self.old else 9) and style(self.lines[stop])!=style(line):stop+=1
            check(stop>i+1,'sidebar',self.locations[i])
            self.record(i,stop,'sidebar')
            used.add(i)
        # Named inline definitions, including creature-independent feature options.
        for i,line in enumerate(self.lines):
            if i in covered or i in used:continue
            if lead(line)[0] not in ('Cambria-Bold','Cambria-BoldItalic'):continue
            if not self.old and i<self.starts[5]:continue
            name=compact(lead(line)[2])
            if not name or not name[0].isalpha() or not name.endswith(('.',':')):continue
            stop=next((j for j in range(i+1,len(w)) if j in self.anchors or
                       lead(self.lines[j])[0] in ('Cambria-Bold','Cambria-BoldItalic')),len(w))
            self.record(i,stop,'inlineDefinition',name[:-1])

    def reconcile(self):
        # A separate text stream supplies the progression denominator and page order.
        # Captions and repeated level starts are independent of layout x/y coordinates.
        for n,raw in enumerate(self.rawBody,1):
            def signature(t):
                t=''.join(unicodedata.normalize('NFKC',t.replace('ʼ','’')).split())
                return re.sub(r'\.{2,}','..',t) if not self.old and 2<=n<=4 else t
            check(signature(raw)==signature(''.join(self.words[self.starts[n]:self.starts[n+1]])),
                  'ordered source drift',n)
        levels=[r for r in self.records if r['category']=='classLevel']
        for n in {r['location'][0]for r in levels}:
            raw=self.rawBody[n-1]
            pattern=r'\b(\d{1,2})(?:st|nd|rd|th) \+([2-6])\b' if self.old else r'\b(\d{1,2}) \+([2-6])\b'
            found=[]
            for m in re.finditer(pattern,raw):
                if int(m[1])==len(found)+1 and int(m[2])==2+len(found)//4:
                    found.append((int(m[1]),int(m[2])))
            typed=[(r['data']['level'],r['data']['proficiency']) for r in levels if r['location'][0]==n]
            check(found==typed,'progression markers',n,found)
        # Compare actual spell membership statements with class list records.
        # A discrepancy is evidence to retain, never an implicit precedence rule.
        for item in self.records:
            if item['category']=='spell':
                start,end=item['span']
                data=item['data']
                data['scaling']=[j for j in range(data['description'],end)
                     if self.words[j].startswith(('At Higher Levels.', 'Using a Higher-Level Spell Slot.',
                                                 'Cantrip Upgrade.'))]
                data['componentKinds']=re.findall(r'\b[VSM]\b',data['components'].split('(')[0])
                check(data['componentKinds'],'missing component vocabulary',item['name'])
                data['concentration']=data['duration'].lower().startswith('concentration')
                data['ritual']='ritual' in (data['heading']+' '+data['casting']).lower()
        check(not self.old or not self.issues,'unexpected legacy source finding',self.issues)

    def references(self):
        # Only direct quoted citations. Names in prose are not automatically dependencies.
        def label(t):return letters(t).casefold()
        names=defaultdict(list)
        headings=defaultdict(list)
        for r in self.records:
            key=label(r['name'].split(' [')[0])
            names[key].append(r['id'])
            if r['category']=='chapter':headings[key].append(r['id'])
        references=[]
        for i,line in enumerate(self.words):
            if 'see' not in line.lower():continue
            chunk=' '.join(self.words[i:i+4])
            for match in re.finditer(r'\bsee\s+“([^”]+)”',chunk,re.I):
                if match.start()>=len(line):break
                key=label(match[1])
                candidates=headings.get(key) or names.get(key,[])
                # Reviewed section references with competing headings or table captions.
                reviewed={'2014':{'languages':(59,55),'concentration':(102,32)},
                          '2024':{'proficiency':(8,54),'combat':(13,29),'actions':(9,45),
                                  'hirelings':(102,18),'adventuringgear':(94,77)}}
                if len(candidates)>1 and key in reviewed[self.edition]:
                    page,line=reviewed[self.edition][key]
                    target=self.uid(self.starts[page]+line-3)
                    check(target in candidates,'citation target',key)
                    candidates=[target]
                if not self.old and len(candidates)>1:
                    # Explicit containing chapters disambiguate these names. The
                    # terrain footnote points to the Vehicles rule in that section.
                    target=None
                    if key=='improvisedweapons' and 'in “Rules Glossary.”' in chunk:target=(183,88)
                    if key=='poison' and 'in “Gameplay Toolbox”' in chunk:target=(197,3)
                    if key=='vehicles' and 'waterborne' in line:target=(192,39)
                    # Only the toolbox Travel Pace section contains the daily duration limit.
                    if key=='travelpace' and 'that creature can travel' in line:target=(192,4)
                    if target:
                        page,offset=target
                        resolved=self.uid(self.starts[page]+offset-3)
                        check(resolved in candidates,'citation target',key)
                        candidates=[resolved]
                references.append(dict(at=i,title=match[1],matches=candidates))
        self.citations=references

    def character_options(self):
        w=self.words
        def ability_list(source):
            return re.findall(r'\b(?:Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma)\b',source)
        groups=defaultdict(dict)
        for r in self.records:groups[r['category']][r['name']]=r
        tables=groups['table']
        for name,owner in groups['class'].items():
            a,b=owner['span']
            data=owner['data']
            if self.old:
                table=tables['Multiclassing Prerequisites']
                i=w.index(name,*table['span'])
                requirement=w[i+1]
                check(set(re.findall(r'\d+',requirement))=={'13'},name)
                data['prerequisiteLocation']=self.locations[i]
                data['abilityMinimum']=13
                gain=tables['Multiclassing Proficiencies']
                j=w.index(name,*gain['span'])
                k=next((x for x in range(j+1,gain['span'][1]) if w[x] in groups['class']),gain['span'][1])
                data['multiclassTraining']=' '.join(w[j+1:k])
                dice=w[a+4]
                saves=next(v for v in w[a:a+23] if v.startswith('Saving Throws:'))
            else:
                i=tables['Core '+name+' Traits']['span'][0]
                requirement=w[i+2]
                dice=w[i+4]
                saves=w[i+7]
                data['traitTable']=self.uid(i)
                data['prerequisiteLocation']=self.locations[i+2]
            data['classAbilities']=ability_list(requirement)
            data['combination']='any' if ' or ' in requirement else 'all'
            data['saves']=ability_list(saves)
            check(1<=len(data['classAbilities'])<=2 and len(data['saves'])==2,name)
            data['hitDie']=int(re.search(r'[dD](\d+)',dice)[1])
            check(data['hitDie'] in (6,8,10,12),name)
            if not self.old:
                minimum=next(x for x in range(self.starts[24],self.starts[26])
                             if 'at least 13 in the primary ability' in w[x])
                data['abilityMinimum']=int(re.search(r'\d+',w[minimum])[0])
                data['minimumLocation']=self.locations[minimum]
            for r in self.records:
                if r['category']=='classSection' and a<=r['span'][0]<b:
                    r['data']['owner']=owner['id']
        for r in groups['background'].values():
            i,j=r['span']
            data=r['data']
            source=compact(' '.join(w[i+1:j]))
            if not self.old:
                data['abilities']=ability_list(w[i+1])
                feat=w[i+2].split(': ')[1].split(' (')[0]
                data['feat']=groups['feat'][feat]['id']
                check(len(data['abilities'])==3,r['name'])
            line=re.search(r'Skill Proficiencies: (.+?) (?:Tool Proficienc|Languages:)',source)
            check(line,r['name'])
            data['skills']=[groups['skill'][s]['id'] for s in re.split(', | and ',line[1])]
            check(len(data['skills'])==2,r['name'])
        if self.old:
            for name in ['Hill Dwarf','High Elf','Lightfoot','Rock Gnome']:
                i=next(i for i in self.anchors if w[i]==name and i<self.starts[8])
                ancestor=next(r for r in groups['race'].values() if r['span'][0]<=i<r['span'][1])
                r=next(r for r in self.records if r['span'][0]==i)
                r.update(category='subrace',data={'ancestor':ancestor['id']})

    def progression_links(self):
        def key(s):return letters(s).casefold()
        for cls in [r for r in self.records if r['category']=='class']:
            sub=next(r for r in self.records if r['id']==cls['data']['subclass'])
            levels=[r for r in self.records if r['category']=='classLevel' and r['data']['parent']==cls['id']]
            base=defaultdict(list)
            specialized=defaultdict(list)
            for record in self.records:
                pos=record['span'][0]
                if not cls['span'][0]<pos<cls['span'][1]:continue
                if record['category']!=('classSection' if self.old else 'levelFeature'):continue
                title=record['name']
                if pos<sub['span'][0]:
                    base[key(title)].append(record)
                    continue
                if self.old:
                    evidence=' '.join(self.words[pos+1:pos+6])
                    first=re.search(r'(\d+)(?:st|nd|rd|th) level',evidence)
                    # These paragraphs introduce a schedule or an option at subclass selection.
                    if title in ('Oath Spells','Tenets of Devotion'):schedule=[3]
                    elif title=='Expanded Spell List':schedule=[1]
                    elif title=='Circle Spells':
                        check('3rd, 5th, 7th, and 9th' in evidence,evidence)
                        schedule=[3,5,7,9]
                    else:
                        check(first,'subclass level',title)
                        schedule=[int(first[1])]
                    record['data']['subclass']=sub['id']
                    record['data']['levels']=schedule
                else:schedule=[record['data']['level']]
                for level in schedule:specialized[level].append(record['id'])
            for row in levels:
                data=row['data']
                lvl=data['level']
                links=[]
                for name in data['features'].split(', '):
                    if name in ('—','̶'):continue
                    if name.endswith(' feature'):
                        check(specialized[lvl],'missing subclass feature',cls['name'],lvl)
                        continue
                    title=name.split(' (')[0]
                    alias={'Signature Spell':['Signature Spells'],
                           'Aura improvements':['Aura of Protection','Aura of Courage'],
                           'Favored Enemy and Natural Explorer improvements':['Favored Enemy','Natural Explorer']}
                    for target in alias.get(title,[title.removesuffix(' improvement')]):
                        options=base[key(target)]
                        if len(options)>1:
                            if self.old and title=='Eldritch Invocations':options=options[:1]
                        if len(options)>1:
                            options=[r for r in options if r['data'].get('level')==lvl]
                        check(len(options)==1,'feature target',cls['name'],lvl,target,len(options))
                        links.append(options[0]['id'])
                data['featureRefs']=links
                data['subclassRefs']=specialized[lvl]

    def stat_fields(self):
        field_header=re.compile(
            r'\b(Saving Throws|Skills|Damage (?:Immunities|Resistances?|Vulnerabilities)|'
            r'Condition Immunities|Senses|Languages|Challenge) ' if self.old else
            r'\b(Skills|Vulnerabilities|Resistances|Immunities|Gear|Senses|Languages|CR) ')
        for record in self.records:
            if record['category']!='statblock':continue
            start,end=record['span']
            data=record['data']
            limit=next((k for k in range(start+2,end)
                        if self.words[k] in ('Actions','Traits','Reactions') or
                        'BoldItalic' in lead(self.lines[k])[0]),end)
            if data['parts']:
                limit=min(limit,self.part_starts[data['parts'][0]])
            header=compact(' '.join(self.words[start+2:limit]))
            labels=list(field_header.finditer(header))
            fields={}
            for j,label in enumerate(labels):
                key=label[1]
                stop=labels[j+1].start() if j+1<len(labels) else len(header)
                check(key not in fields,'duplicate stat field',record['name'],key)
                fields[key]=header[label.end():stop].strip()
            check(fields.get('Senses') and fields.get('Languages'),'incomplete header',record['name'])
            cr=fields.get('Challenge' if self.old else 'CR')
            if cr is None:
                check(self.old and record['name']=='Giant Fly','unexplained CR gap',record['name'])
            data['challenge']=cr.split()[0] if cr else None
            data['attributes']=fields

    def subclass_spells(self):
        names={letters(r['name']).casefold():r for r in self.records if r['category']=='spell'}
        classes={r['name']:r for r in self.records if r['category']=='class'}
        lands=('Arctic','Coast','Desert','Forest','Grassland','Mountain','Swamp') if self.old else (
            'Arid Land','Polar Land','Temperate Land','Tropical Land')
        tables={'Life Domain Spells':'Cleric','Oath of Devotion Spells':'Paladin',
                **{land:'Druid' for land in lands}}
        if self.old:tables['Fiend Expanded Spells']='Warlock'
        else:tables.update({'Draconic Spells':'Sorcerer','Fiend Spells':'Warlock'})
        seen=set()
        for table in list(self.records):
            title=table['name']
            if table['category']!='table' or title not in tables:continue
            check(title not in seen,'duplicate grant table',title)
            seen.add(title)
            cls=tables[title]
            a,b=table['span']
            expanded=title=='Fiend Expanded Spells'
            levels=([1,2,3,4,5] if expanded else [3,5,9,13,17] if cls=='Paladin' else
                    [1,3,5,7,9] if self.old and cls=='Cleric' else [3,5,7,9])
            starts=[i for i in range(a+1,b) if re.fullmatch(r'\d+(?:st|nd|rd|th)?',self.words[i])]
            check([int(re.match(r'\d+',self.words[i])[0]) for i in starts]==levels,'grant levels',title)
            for level,i,end in zip(levels,starts,starts[1:]+[b],strict=True):
                spells=[]
                for printed in ' '.join(self.words[i+1:end]).split(','):
                    entry=names.get(letters(printed).casefold())
                    check(entry,'grant spell',title,printed)
                    if expanded:check(entry['data']['level']==level,'expanded rank',title,printed)
                    spells.append(entry['id'])
                check(spells and len(set(spells))==len(spells),'grant row',title)
                self.record(i,end,'tableRow',str(level),parent=table['id'],cells=dict(
                    threshold=level,spells=spells,owner=classes[cls]['id'],choice=title if title in lands else None,
                    mode='expanded' if expanded else 'prepared'))
        check(seen==set(tables),'grant tables',seen^set(tables))

    def table_rows(self):
        # The two-column CR tables interleave left and right pairs in print order.
        formats={
            'Standard Languages':(4,'language speakers script',8) if self.old else (3,'roll language',10),
            'Exotic Languages':(4,'language speakers script',8),
            'Mounts and Other Animals':(6,'item price speed capacity',8) if self.old else (4,'item capacity price',8),
            'Waterborne Vehicles':(4,'ship price speed',6),
            'Airborne and Waterborne Vehicles':(10,'ship speed crew passengers cargo ac hp threshold price',7),
            'Lifestyle Expenses':(3,'lifestyle dailyPrice',7),
            'Damage Severity by Level':(5,'range setback dangerous deadly',4),
            'Creature Size and Space':(4,'size feet squares',6),
            'Coin Values':(3,'coin gp',5),
            'Spellcasting Services':(4,'spellLevel availability price',7),
            'Spell Scroll Costs':(6,'spellLevel time price',10),
            'Water Needs per Day':(3,'size water',6),
            'Object Armor Class':(3,'substance ac',7) if self.old else (5,'ac substance',7),
            'Object Hit Points':(4,'size fragile resilient',4),
            'Carrying Capacity':(4,'size carry haul',5),
            'Creating Spell Slots':(5,'rank points',5) if self.old else (7,'rank points minimum',5),
            'Precipitation':(3,'stage condition',5),
            'Temperature':(3,'stage condition',6),
            'Wind':(3,'stage condition',5),
            'Trap Save DCs and Attack Bonuses':(4,'danger save attack',3),
            'Donning and Doffing Armor':(4,'category don doff',4),
            'Standard Exchange Rates':(7,'coin cp sp ep gp pp',5),
            'Food Needs per Day':(5,'size food',6),
            'Character Advancement':(4,'xp level bonus' if self.old else 'level xp bonus',20),
            'Hit Dice by Size':(4,'size die average',6),
            'XP Budget per Character':(7,'level low moderate high',20),
            'Damage Types':(3,'type examples',13),
            'Experience Points by Challenge Rating':(5,'challenge xp',34),
            'Proficiency Bonus by Challenge Rating':(7 if self.old else 5,'challenge bonus',34 if self.old else 8),
            'Typical Difficulty Classes':(3,'difficulty dc',6),
            'Ability Modifiers':(3,'score modifier',16),
            'Ability Scores and Modifiers':(3,'score modifier',16 if self.old else 10),
            'Ability Score Point Costs':(3,'score cost',8),
            'Multiclassing Prerequisites':(3,'class minimum',12)
        }
        levels=json.loads((self.folder/'tables.json').read_bytes())['levels']
        W=self.words
        for t in [r for r in self.records if r['category']=='table']:
            name=t['name']
            a,b=t['span']
            if name=='Ranger Features' and not self.old:
                feature=next(r for r in self.records if r['category']=='levelFeature' and
                             r['name']=='Weapon Mastery' and r['span'][0]<a<b<r['span'][1])
                feature['data']['proseSpans']=[[feature['span'][0],a],[b,feature['span'][1]]]
            if name=='Weapons' and not self.old:
                for r in self.records:
                    if r['category']=='section' and r['name'] in ('Mastery Properties','Vex') and r['span'][1]==b:
                        r['span'][1]=a
            if name=='Airborne and Waterborne Vehicles':
                # The bottom of the next price column follows the ship rows in reading order.
                b=W.index('Item',a,b)
                t['span'][1]=b
                t['data']['bands']=[i for i in t['data']['bands'] if i<b]
            if name in ('Food, Drink, and Lodging','Services','Hirelings'):
                ranges=[(a+3,b)]
                if not self.old and name=='Food, Drink, and Lodging':
                    ships=next(row for row in self.records if row['name']=='Airborne and Waterborne Vehicles' and row['category']=='table')
                    lo,hi=ships['span']
                    check(lo==b,'food continuation')
                    start=W.index('Item',lo,hi)
                    ranges.append((start,hi))
                    t['data']['continuation']=[start,hi]
                groups={'Ale':2,'Inn stay (per day)':6,'Inn Stay per Day':6,'Meals (per day)':6,
                        'Meal':6,'Wine':2,'Wine (bottle)':2,'Coach cab':2,'Hireling':2}
                remaining=count=0
                for first,end in ranges:
                    pos=first
                    while pos<end:
                        if W[pos:pos+2]==['Item','Cost']:
                            pos+=2
                            continue
                        if W[pos] in groups:
                            check(not remaining,'price group')
                            label=W[pos]
                            remaining=groups[label]
                            pos+=1
                        item=(label+' / ' if remaining else '')+W[pos]
                        price=W[pos+1]
                        check(re.fullmatch(r'\d+ [csg]p( per (day|mile))?',price,re.I),item,price)
                        self.record(pos,pos+2,'tableRow',item,parent=t['id'],cells=dict(product=item,price=price))
                        remaining=max(0,remaining-1)
                        count+=1
                        pos+=2
                    check(pos==end,'price boundary')
                check(not remaining and count==({'Services':7,'Hirelings':3}.get(name,20 if self.old else 17)),name,count)
                continue
            if name=='Spell Scroll Costs':
                stop=W.index('Casting in Armor',a,b)
                for r in self.records:
                    if r['span'][1]==b and r['span'][0]<=a and r['name'] in ('Spell Scroll Costs','Scribing Spell Scrolls','Cantrips'):
                        r['span'][1]=stop
                t['data']['bands']=[i for i in t['data']['bands'] if i<stop]
                b=stop
            if name in ('Level 1 Hit Points by Class','Fixed Hit Points by Class'):
                start=a+3
                classes={r['name']:r for r in self.records if r['category']=='class'}
                found=[]
                for i in range(start,b):
                    m=re.fullmatch(r'(\d+) \+ Con\. modifier',W[i])
                    if not m:continue
                    names=re.findall(r'[A-Z][a-z]+',' '.join(W[start:i]))
                    base=int(m[1])
                    for label in names:
                        die=classes[label]['data']['hitDie']
                        check(base==(die if name.startswith('Level') else die//2+1),name,label)
                    found+=names
                    self.record(start,i+1,'tableRow',', '.join(names),parent=t['id'],
                                cells=dict(classes=[classes[n]['id'] for n in names],base=base))
                    start=i+1
                check(sorted(found)==sorted(classes) and start==b,name)
                continue
            if name=='Travel Pace':
                starts=[W.index(k,a,b) for k in ('Fast','Normal','Slow')]
                for i,j in zip(starts,starts[1:]+[b]):
                    stride=2 if self.old else 1
                    cells={'pace':W[i]}
                    for n,key in enumerate(('minute','hour','day')):
                        k=i+1+stride*n
                        cells[key]=' '.join(W[k:k+stride])
                        check(cells[key].endswith('feet' if not n else 'miles'),name,key)
                    if self.old:cells['effect']=' '.join(W[i+7:j])
                    self.record(i,j,'tableRow',parent=t['id'],cells=cells)
                continue
            if name=='Tack, Harness, and Drawn Vehicles':
                i=a+4
                while i<b:
                    if W[i]=='Saddle':
                        i+=1
                        continue
                    item=W[i]
                    if item in ('Exotic','Military','Pack','Riding'):item+=' Saddle'
                    price,weight=W[i+1:i+3] if self.old else W[i+1:i+3][::-1]
                    self.record(i,i+3,'tableRow',item,parent=t['id'],cells=dict(item=item,price=price,weight=weight))
                    i+=3
                continue
            if name=='Trinkets':
                starts=[i for i in range(a+3,b) if re.fullmatch(r'\d\d',W[i])]
                check([W[i] for i in starts]==[f'{i%100:02}' for i in range(1,101)],name)
                for n,(i,j) in enumerate(zip(starts,starts[1:]+[b]),1):
                    if W[j-2:j]==['1d100','Trinket']:j-=2
                    check(j>i+1,name,n)
                    self.record(i,j,'tableRow',parent=t['id'],cells=dict(roll=n,trinket=' '.join(W[i+1:j])))
                continue
            if name in ('Gray Bag of Tricks','Rust Bag of Tricks','Tan Bag of Tricks'):
                offset,columns,total=(3 if self.old else 5),'draw monster',8
            elif name=='Size Categories':
                offset,columns,total=(3,'size space',6) if b-a==15 else (4,'size space examples',6)
            elif name=='Draconic Ancestry':
                offset,columns,total=(4,'dragon damage breath',10) if b-a==34 else (3,'dragon damage',10)
            elif name in formats:offset,columns,total=formats[name]
            else:continue
            fields=columns.split()
            width=len(fields)
            seen=set()
            check((b-a-offset)%width==0,name)
            for i in range(a+offset,b,width):
                values=W[i:i+width]
                if values==W[a+1:a+1+width]:continue
                cells=dict(zip(fields,values))
                for k,v in cells.items():
                    if k in ('level','xp','bonus','dc','low','moderate','high','modifier','cost') and v!='0 or 10':
                        cells[k]=int(v.replace(',','').replace('−','-'))
                if name=='Creating Spell Slots':
                    cells['rank']=int(re.match(r'\d+',cells['rank'])[0])
                    cells['points']=int(cells['points'])
                    if not self.old:cells['minimum']=int(cells['minimum'])
                for field in ('ac','stage','draw'):
                    if field in cells:cells[field]=int(cells[field])
                if name=='Character Advancement':check(cells==levels[len(seen)],name,cells)
                key=str(cells.get('language',cells.get('level',values[0])))
                check(key not in seen,name,key)
                seen.add(key)
                self.record(i,i+width,'tableRow',key,parent=t['id'],cells=cells)
            check(len(seen)==total,name,len(seen))

    def challenges(self):
        xp={}
        bonus={}
        for r in self.records:
            if r['category']!='tableRow':continue
            cells=r['data']['cells']
            if 'challenge' not in cells:continue
            cr=cells['challenge']
            if 'xp' in cells:xp[cr]=r
            elif '–' in cr:
                low,high=map(int,cr.split('–'))
                for n in range(low,high+1):bonus[str(n)]=r
                if low==0:
                    for part in ('1/8','1/4','1/2'):bonus[part]=r
            else:bonus[cr]=r
        check(len(xp)==34 and xp.keys()==bonus.keys(),'challenge table')
        for r in self.records:
            if r['category']!='statblock':continue
            data=r['data']
            cr=data['challenge']
            if cr in ('—',None,'None'):continue
            fields=data['attributes']
            raw=fields['Challenge' if self.old else 'CR']
            m=re.fullmatch(r'([0-9/]+) \((?:XP )?([0-9,]+)(?: XP)?(?:, or ([0-9,]+) in lair)?(?:; PB \+([2-9]))?\)',raw)
            check(m and m[1]==cr and cr in xp,'CR syntax',r['name'],raw)
            pb=bonus[cr]['data']['cells']['bonus']
            check(self.old or int(m[4])==pb,'PB discrepancy',r['name'])
            printed=int(m[2].replace(',',''))
            standard=xp[cr]['data']['cells']['xp']
            mismatch=printed not in ((0,10) if cr=='0' else (standard,))
            if mismatch:self.issues.append(['challenge-xp',r['name'],r['location'],printed,standard])
            data['rating']=dict(xp=printed,inLair=int(m[3].replace(',','')) if m[3] else None,
                                proficiency=pb,xpRef=xp[cr]['id'],bonusRef=bonus[cr]['id'],review=mismatch)

    def persist(self):
        records=sorted(self.records,key=lambda r:r['span'][0])
        identifiers={r['id'] for r in records}
        check(len(identifiers)==len(records),'duplicate registration')
        pageOffsets=list(self.starts.values())
        # Store source text only once. Overlapping semantic spans share the same line array.
        delta=[0]*(len(self.words)+1)
        for r in records:
            a,b=r['span']
            delta[a]+=1
            delta[b]-=1
            refs=r['data']
            targets=[refs[k] for k in ('parent','spell','subclass') if k in refs]
            for k in ('levels','parts','lists','featureRefs','subclassRefs'):
                targets.extend(v for v in refs.get(k,[]) if isinstance(v,str))
            check(set(targets)<=identifiers,'local reference',r['id'])
            check(r['name'].strip(),'empty title',r['location'])
        depth=0
        uncaptured=[]
        for i,line in enumerate(self.words):
            depth+=delta[i]
            if not depth and line:uncaptured.append(self.locations[i])
        check(not uncaptured,'unmapped text',len(uncaptured),uncaptured[:4])
        report=dict(source=self.pin['sha256'],edition=self.edition,revision=self.pin['revision'],
                    lines=self.words,citations=self.citations,pageOffsets=pageOffsets,records=records,findings=self.issues)
        save(self.folder/'semantic.json',report)


    def run(self):
        self.progression()
        self.spells()
        self.magic_items()
        self.creatures()
        self.part_starts={r['id']:r['span'][0] for r in self.records if r['category']=='creaturePart'}
        self.stat_fields()
        self.options()
        self.spell_lists()
        self.tables()
        self.sections()
        self.character_options()
        self.progression_links()
        self.subclass_spells()
        self.table_rows()
        self.challenges()
        self.reconcile()
        self.references()
        self.persist()
        print(self.edition,len(self.records),'source records',len(self.issues),'source findings')

if __name__=='__main__':
    for e,p in json.loads(Path('tools/srd/sources.json').read_text()).items():
        Source(e,p).run()
