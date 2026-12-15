"""Offline build inputs. Preserve source coordinates, not inferred reading order."""
from collections import Counter
import hashlib, json, pathlib, re, subprocess, unicodedata
import fitz

root = pathlib.Path('.srd-cache')
root.mkdir(exist_ok=True)
pins = json.loads(pathlib.Path('tools/srd/sources.json').read_text())
def require(ok, label):
    if not ok:
        raise ValueError(label)
def digest(b):
    return hashlib.sha256(b).hexdigest()
def tokens(text):
    return Counter(c for c in unicodedata.normalize('NFKC', text) if c.isalnum())
def write(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(',',':'))+'\n')
def compact(text):
    return re.sub(r'\s+', '', text)
require(fitz.VersionBind=='1.26.6','use PyMuPDF 1.26.6')
for edition,pin in pins.items():
    folder = root/pin['sha256']
    folder.mkdir(exist_ok=True)
    path = folder/'source.pdf'
    if not path.exists():
        data = subprocess.check_output(['curl','-fsSL','--proto','=https','--proto-redir','=https',pin['url']])
        require(digest(data)==pin['sha256'],edition)
        path.write_bytes(data)
    data = path.read_bytes()
    require(digest(data)==pin['sha256'],edition)
    out = folder/'layout.json'
    if not out.exists():
        doc=fitz.open(stream=data,filetype='pdf')
        pages=[]
        for page in doc:
            lines=[]
            for block in page.get_text('dict',flags=fitz.TEXTFLAGS_DICT & ~fitz.TEXT_PRESERVE_IMAGES)['blocks']:
                for line in block.get('lines',[]):
                    spans=[[s['font'],round(s['size'],2),s['text']] for s in line['spans']]
                    lines.append([*[round(x,2) for x in line['bbox']],spans])
            pages.append(lines)
        write(out,dict(toc=doc.get_toc(),pages=pages))
    independent = folder/'poppler.txt'
    if not independent.exists():
        independent.write_bytes(subprocess.check_output(['pdftotext','-raw','-enc','UTF-8',str(path),'-']))
    for cached in (out,independent):
        require(digest(cached.read_bytes())==pin[cached.name], 'unexpected extraction: '+cached.name)
    pages=json.loads(out.read_text())['pages']
    reference=independent.read_text().split('\f')
    require(len(pages)==pin['pages']==len(reference)-1 and not reference[-1],edition)
    texts=['\n'.join(''.join(s[2] for s in line[4]) for line in page) for page in pages]
    require(compact(pin['notice']) in compact(texts[0]),'attribution')
    summary=[]
    for n,(text,other) in enumerate(zip(texts,reference),1):
        a,b=tokens(text),tokens(other)
        require(tokens(text.replace('ʼ','’'))==tokens(other.replace('ʼ','’')),(edition,n))
        summary.append(dict(page=n,lines=len(pages[n-1]),glyphs=a.total(),
                            layoutOnly=(a-b).total(),popplerOnly=(b-a).total(),
                            textHash=digest(text.encode())))
    write(folder/'audit.json',summary)
    print(edition,len(data),len(pages),sum(not r['layoutOnly'] and not r['popplerOnly'] for r in summary),'matching multisets')
