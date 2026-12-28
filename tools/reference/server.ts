import {createServer} from 'node:http'
import {session} from './session.ts'

const escape=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
export function render(view:ReturnType<typeof session>){
  const {revision,hp,text,inventory,die,purpose,choices}=view
  const label=purpose==='check.performance'?'Performance':purpose==='save.dexterity'?'Dexterity save':'Slashing damage'
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>The Clockwork Stage</title>
<style>body{background:#152633;color:#fbf2da;font:1.2rem/1.6 system-ui;margin:10vh auto;max-width:34rem;padding:1rem}
h1{font:2.6rem Georgia;color:#fedda2}button,input{font:inherit;padding:.45rem;margin:.5rem;background:#fedda2;color:#152633;border-radius:.4rem}small{color:#abdcd6}</style>
<main><small>SOLO · LOCAL TEST · SRD 5.1</small><h1>The Clockwork Stage</h1>
<p>HP ${hp} / 11 · ${inventory.map(x=>escape(x.name)+' × '+x.count).join(', ')||'Empty pack'}</p>
<p>${escape(text)}</p><form method="post"><input type="hidden" name="revision" value="${revision}">
${choices.map(x=>'<button name="answer" value="'+escape(x.id)+'">'+escape(x.label)+'</button>').join('')}
${die?'<label>'+label+' · manual d'+die+' <input required name="answer" type="number" min="1" max="'+die+'"></label><button>Resolve</button>':''}
</form><small>Saved locally · Move ${revision}</small></main></html>`
}
export function localServer(file:string,port=4173){
  const host='127.0.0.1:'+port
  return createServer({requestTimeout:5000,maxHeaderSize:4096},async(req,res)=>{
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'")
    if(req.url!=='/'||req.headers.host!==host) return res.writeHead(403).end()
    try{
      if(req.method==='GET'){
        const html=render(session(file))
        return res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(html)
      }
      if(req.method!=='POST'||req.headers.origin!=='http://'+host||
        req.headers['content-type']!=='application/x-www-form-urlencoded') return res.writeHead(403).end()
      let body=''
      for await(const part of req){
        body+=part
        if(body.length>512) throw Error('SIZE')
      }
      const fields=new URLSearchParams(body)
      const revision=fields.get('revision')
      const answer=fields.get('answer')
      if(fields.size!==2||!revision||!/^\d+$/.test(revision)||!answer) throw Error('FORM')
      session(file,{revision:Number(revision),answer})
      res.writeHead(303,{Location:'/'}).end()
    }catch{res.writeHead(409).end('Command or save rejected. Reload the current session.')}
  })
}
if(import.meta.main) localServer('.srd-cache/stage-save.json').listen(4173,'127.0.0.1',()=>console.log('http://127.0.0.1:4173/'))
