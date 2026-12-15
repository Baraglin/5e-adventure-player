// Inputs have already passed strict decoding, the pinned schema and digest checks.
type Row = Record<string, any>
type Issue = {layer:string, code:string, record:string, path:string, severity:string}
type Evidence = {
  digest:string, privateSources:string[], redistribution:string[],
  disclosuresReviewed:boolean, playabilityReviewed:boolean, approvedDigest?:string
}
const catalogues = new Map([
  ['2014', {revision:'slice-1', edition:'5.1'}],
  ['2024', {revision:'slice-1', edition:'5.2.1'}]
])
const refs = new Set('scene location npcs present choices triggers start npc line replies origin label subject ref fact quest encounter creature item epilogue quests asset source'.split(' '))
const controls = new Set('scene dialogue choice trigger request encounter ending'.split(' '))
const kind = (id:string) => id.split(':')[0]
const unique = (list:string[]) => new Set(list).size === list.length
const unsafe = /<\s*\/?(?:script|iframe|object|embed|svg|style|link|img)\b|\bon\w+\s*=|(?:javascript|vbscript|data|file)\s*:|\b(?:fetch|eval|import|require|Function)\s*\(|\b(?:load|resolve|download|fetch)\s+https?:|\]\(\s*(?:https?:)?\/\/|-----BEGIN .*PRIVATE KEY|\bbearer\s+[\w.-]{16,}|(?:api[_-]?key|password|token)\s*[:=]\s*\S/i

function closure(start:string[], edges:Map<string,Set<string>>) {
  const seen = new Set(start)
  for (const id of seen) for (const next of edges.get(id) ?? []) seen.add(next)
  return seen
}

export function qualify(p:Row, limits:Row, trusted?:Evidence) {
  const issues:Issue[] = []
  const rows = new Map<string,Row>()
  const paths = new Map<string,string>()
  const referenced=new Set<string>()
  const eventHandlers=new Map<string,Set<string>>()
  const graph = new Map<string,Set<string>>()
  const back = new Map<string,Set<string>>()
  const automatic = new Map<string,Set<string>>()
  let edges = 0
  function report(layer:string,code:string,id=p.id,suffix='',severity='error') {
    issues.push({layer,code,record:id,path:(paths.get(id) ?? '')+suffix,severity})
  }
  function finish() {
    issues.sort((a,b)=>{
      const x = [a.layer,a.path,a.code,a.record].join('|')
      const y = [b.layer,b.path,b.code,b.record].join('|')
      return x<y?-1:x>y?1:0
    })
    const ok = (...layers:string[])=>!issues.some(i=>layers.includes(i.layer)&&i.severity!=='notice')
    const semantic = ok('semantic','graph','catalogue','limits')
    const privateDraft = semantic && ok('security') && !issues.some(i=>i.layer==='rights' && i.code!=='REDISTRIBUTION')
    const releaseReview = privateDraft && ok('rights','release review')
    return {digest:p.sha256,structural:true,integrity:true,semantic,privateDraft,releaseReview,
      publicationAuthorized:releaseReview && ok('approval'),diagnostics:issues}
  }

  let count = 0
  for (const [group,records] of Object.entries(p)) {
    if (!Array.isArray(records)) continue
    for (const [index,row] of records.entries()) {
      if (++count>limits.records) {
        report('limits','RECORD_LIMIT',p.id,'/'+group)
        return finish()
      }
      const path = '/'+group+'/'+index
      if (rows.has(row.id)) {
        issues.push({layer:'semantic',code:'DUPLICATE_ID',record:row.id,path:path+'/id',severity:'error'})
        continue
      }
      paths.set(row.id,path)
      rows.set(row.id,row)
    }
  }
  const link = (map:Map<string,Set<string>>,a:string,b:string)=>{
    if (!map.has(a)) map.set(a,new Set())
    map.get(a)!.add(b)
  }
  function connect(a:string,b:string,auto=false) {
    if (++edges>limits.edges) return
    link(graph,a,b)
    link(back,b,a)
    if (auto) link(automatic,a,b)
  }
  const catalogue = catalogues.get(p.compatibility.edition)
  if (catalogue?.revision!==p.compatibility.catalogue || catalogue?.edition!==p.compatibility.srd)
    report('catalogue','CATALOGUE_PIN',p.id,'/compatibility')
  const m = p.metadata
  if (m.partyMin>m.partyMax || m.levelMin>m.levelMax) report('semantic','RANGE',p.id,'/metadata')
  const modes = p.compatibility.modes
  if (!unique(modes)||modes.some((mode:string)=>!p.entries.some((e:Row)=>e.mode===mode)))
    report('semantic','MODE_COVERAGE',p.id,'/compatibility/modes')
  for (const e of p.entries) {
    if (!modes.includes(e.mode)||e.min>e.max||e.min<m.partyMin||e.max>m.partyMax||
        e.levelMin>e.levelMax||e.levelMin<m.levelMin||e.levelMax>m.levelMax||
        (e.mode==='solo'&&(e.min!==1||e.max!==1)))
      report('semantic','ENTRY_RANGE',e.id)
  }
  for (const v of p.variables) {
    const d = v.domain
    if (d.kind==='integer' && (d.min>d.initial||d.initial>d.max) ||
        d.kind==='enum' && (!unique(d.values)||!d.values.includes(d.initial)))
      report('semantic','INITIAL_VALUE',v.id,'/domain')
  }
  const stages = new Map<string,Set<string>>()
  for (const q of p.quests) {
    const adj = new Map<string,Set<string>>()
    for (const e of q.edges) {
      if (q.final.includes(e.from)||adj.get(e.from)?.has(e.to)) report('semantic','QUEST_EDGE',q.id,'/edges')
      link(adj,e.from,e.to)
      edges++
    }
    const seen = closure([q.initial],adj)
    stages.set(q.id,seen)
    if (!unique(q.final)||q.final.some((k:string)=>!seen.has(k))||
        q.edges.some((e:Row)=>!seen.has(e.from))||[...seen].some(k=>!q.final.includes(k)&&!adj.has(k)))
      report('graph','QUEST_PROGRESSION',q.id)
  }

  function pointer(path:string) {
    if (path==='/') return true
    let x:any=p
    for (const k of path.slice(1).split('/')) {
      if (!x || typeof x!=='object' || (Array.isArray(x)&&!/^([1-9]\d*|0)$/.test(k)) || !Object.hasOwn(x,k)) return false
      x=x[k]
    }
    return true
  }
  const mapped = new Set<string>()
  for (const o of [...p.origins,...p.reviews]) {
    if (!pointer(o.target)) report('semantic','UNKNOWN_POINTER',o.id,'/target')
    if (o.classification) {
      if (mapped.has(o.target)||!o.reason.trim()||o.evidence.some((v:string)=>!v.trim()))
        report('semantic','ORIGIN_EVIDENCE',o.id)
      mapped.add(o.target)
    }
    if (o.status==='blocking') report('release review','BLOCKING_FINDING',o.id,'/status')
  }
  const pins = trusted?.digest===p.sha256 ? trusted : undefined
  if (!pins?.disclosuresReviewed) report('release review','PROSE_REVIEW',p.id,'/presentations','review')
  if (!pins?.playabilityReviewed) report('release review','PLAYABILITY_REVIEW',p.id,'/entries','review')
  if (pins?.approvedDigest!==p.sha256) report('approval','DIGEST_APPROVAL',p.id,'/sha256')
  if (!unique(p.sources.map((s:Row)=>s.key))||!p.sources.some((s:Row)=>s.key==='manuscript'))
    report('rights','SOURCE_INVENTORY',p.id,'/sources')
  for (const s of p.sources) {
    if (!s.key.trim()||!s.claim.trim()||!s.basis.trim()||
        (s.basis!=='USER_OWNED'||s.claim!=='PROJECT_ORIGINAL')&&(!s.credit?.trim()||!s.notice?.trim()))
      report('rights','ATTRIBUTION',s.id)
    if (s.distribution==='unknown'||!pins?.privateSources.includes(s.id))
      report('rights','PRIVATE_EVIDENCE',s.id,'/distribution')
    if (s.distribution!=='cleared'||!pins?.redistribution.includes(s.id))
      report('rights','REDISTRIBUTION',s.id,'/distribution')
  }
  if (p.assets.length>limits.mediaCount) report('limits','MEDIA_COUNT',p.id,'/assets')
  for (const a of p.assets) {
    if (a.sha256!==rows.get(a.source)?.sha256) report('rights','ASSET_HASH',a.id,'/sha256')
    if (a.bytes>limits.mediaBytes) report('limits','MEDIA_BYTES',a.id,'/bytes')
    if (!a.alt.trim()) report('security','ALT_REQUIRED',a.id,'/alt')
    report('release review','VERIFY_MEDIA_BYTES',a.id,'/sha256','review')
  }
  for (const i of p.items) if (i.template!=='treasure') report('catalogue','ITEM_TEMPLATE',i.id,'/template')
  // No creature template has an approved slice-1 ruling.
  for (const c of p.creatures) report('catalogue','CREATURE_TEMPLATE',c.id,'/template')

  for (const t of p.triggers) {
    if (t.repeat==='always'&&['fact','quest'].includes(t.event)) link(eventHandlers,t.subject,t.id)
  }
  function checkText(text:string,id:string,path:string) {
    if (unsafe.test(text)) report('security','ACTIVE_CONTENT',id,path)
  }
  checkText(m.title,p.id,'/metadata/title')
  checkText(m.language,p.id,'/metadata/language')
  checkText(p.source.adventure_id,p.id,'/source/adventure_id')
  // Only conjunctions provide unconditional local bounds. Never infer facts across turns.
  function bounds(row:Row,ref:string,d:Row) {
    let low=d.min, high=d.max
    const todo=[row.visible,row.eligible,row.guard].filter(Boolean)
    for (const c of todo) {
      if (c.op==='all') todo.push(...c.args)
      if (c.op!=='number'||c.ref!==ref) continue
      if (c.test!=='gte') high=Math.min(high,c.value)
      if (c.test!=='lte') low=Math.max(low,c.value)
    }
    return {low,high}
  }
  function walk(x:any,id:string,path:string,key='',depth=0) {
    if (typeof x==='string') {
      if (refs.has(key)) {
        referenced.add(x)
        if (!rows.has(x)) report('semantic','MISSING_REFERENCE',id,path)
      }
      checkText(x,id,path)
      return
    }
    if (!x || typeof x!=='object') return
    if (Array.isArray(x)) {
      if (refs.has(key)&&!unique(x)) report('semantic','DUPLICATE_REFERENCE',id,path)
      x.forEach((v,i)=>walk(v,id,path+'/'+i,key,depth))
      return
    }
    if (['guard','visible','eligible','args','arg'].includes(key) && ++depth>limits.conditionDepth) {
      report('limits','CONDITION_DEPTH',id,path)
      return
    }
    const target = rows.get(x.ref)
    if (target?.domain) {
      const d = target.domain
      const type = ['flag','setFlag'].includes(x.op)?'flag':['enum','setEnum'].includes(x.op)?'enum':'integer'
      if (d.kind!==type || type==='enum'&&!d.values.includes(x.value))
        report('semantic','OPERAND_TYPE',id,path)
      else if (type==='integer') {
        if (x.op==='add') {
          const {low,high}=bounds(rows.get(id)!,x.ref,d)
          if (low+x.value>d.max||high+x.value<d.min) report('semantic','ADD_OVERFLOW',id,path)
          else if (low+x.value<d.min||high+x.value>d.max)
            report('semantic','CHECK_ADD_AT_RUNTIME',id,path,'notice')
        } else if (x.op==='setNumber'&&(x.value<d.min||x.value>d.max))
          report('semantic','SET_RANGE',id,path)
        else if (x.op==='number' && (x.test!=='gte'&&x.value<d.min||x.test!=='lte'&&x.value>d.max))
          report('graph','IMPOSSIBLE_COMPARISON',id,path,'notice')
      }
    }
    if (x.op==='stage'&&!stages.get(x.quest)?.has(x.value)) report('semantic','UNKNOWN_STAGE',id,path)
    if (x.op==='advance') {
      const row=rows.get(id)!
      const guards=[row.visible,row.eligible,row.guard].filter(Boolean)
      for (const g of guards) if (g.op==='all') guards.push(...g.args)
      const current=guards.find(g=>g.op==='stage'&&g.quest===x.quest)
      if (!rows.get(x.quest)?.edges.some((e:Row)=>e.to===x.to&&(!current||current.value===e.from)))
        report('semantic','ILLEGAL_STAGE',id,path)
    }
    if (x.next) {
      const writes = new Set<string>()
      if (x.effects.length>limits.queuedEvents) report('limits','QUEUE_LIMIT',id,path)
      for (const effect of x.effects) {
        if (effect.op==='advance'||effect.op==='grant') {
          for (const handler of eventHandlers.get(effect.quest??effect.fact)??[]) {
            connect(id,handler,true)
          }
        }
        const dest = effect.quest ?? effect.fact ?? effect.ref
        if (effect.op!=='show'&&writes.has(dest)) report('semantic','CONFLICTING_EFFECTS',id,path+'/effects')
        writes.add(dest)
      }
      const n=x.next
      if (n.kind==='ending') {
        const quests=rows.get(n.ref)?.quests??[]
        for (const effect of x.effects) if (effect.op==='advance'&&quests.includes(effect.quest)&&
          !rows.get(effect.quest)?.final.includes(effect.to)) report('semantic','NONFINAL_QUEST',id,path)
      }
      if (n.kind==='request' && limits.pendingRequests<1) report('limits','PENDING_LIMIT',id,path)
      if (n.kind==='dialogue'&&rows.get(n.ref)&&impossible(rows.get(n.ref)!.guard))
        report('graph','IMPOSSIBLE_DIALOGUE',id,path+'/next')
      if (n.kind==='scene'&&kind(id)==='trigger'&&rows.get(id)?.event==='enter'&&
          rows.get(id)?.subject===n.ref&&rows.get(id)?.repeat==='always'&&rows.get(id)?.guard.op==='always')
        report('graph','FORCED_REENTRY',id,path+'/next')
      if (n.kind==='exit') {
        const edge=rows.get(n.encounter)?.plan.exits[n.result]
        if (!edge) report('semantic','INVALID_EXIT',id,path+'/next')
        else connect(id,n.encounter+'#'+n.result,true)
      } else if (n.kind!=='resume') {
        const from = path.startsWith('/plan/exits/')?id+'#'+key:id
        connect(from,n.ref,true)
        if (rows.get(n.ref)?.operation?.op==='damage.slashing' &&
            !(rows.get(id)?.operation?.op==='save.dexterity'&&key==='failure'))
          report('catalogue','UNBOUND_SAVE_FAILURES',id,path+'/next')
      }
    }
    for (const [k,v] of Object.entries(x)) walk(v,id,path+'/'+k,k,depth)
  }

  function impossible(c:Row):boolean {
    if (c.op==='not') return c.arg.op==='always'
    if (c.op==='mode') return !modes.includes(c.value)
    if (c.op==='any') return c.args.every(impossible)
    if (c.op==='all') return c.args.some(impossible)||c.args.some((a:Row)=>
      ['flag','enum'].includes(a.op)&&c.args.some((b:Row)=>a.ref===b.ref&&a.op===b.op&&a.value!==b.value))
    const d=rows.get(c.ref)?.domain
    return c.op==='number'&&d?.kind==='integer'&&(c.test!=='gte'&&c.value<d.min||c.test!=='lte'&&c.value>d.max)
  }
  for (const [id,row] of rows) {
    if (kind(id)!=='origin'&&!mapped.has(paths.get(id)!)&&!mapped.has('/'))
      report('semantic','ORIGIN_MISSING',id)
    walk(row,id,'')
    if (row.authority==='party') {
      for (const guard of [row.visible,row.eligible]) {
        const queue=[guard]
        for (const c of queue) {
          if (c.args) queue.push(...c.args)
          if (c.arg) queue.push(c.arg)
          if (rows.get(c.fact??c.ref)?.scope==='actor') report('security','PRIVATE_PARTY_CHOICE',id)
        }
      }
    }
    if (row.choices||row.replies) {
      for (const cid of row.choices??row.replies) {
        const c=rows.get(cid)
        if (c && c.origin!==id) report('semantic','CHOICE_OWNER',cid,'/origin')
        if (c && !impossible(c.visible)&&!impossible(c.eligible)) {
          connect(id,cid)
          if (kind(c.transition.next.ref??'')==='dialogue' && row.npcs) {
            const npc=rows.get(c.transition.next.ref)?.npc
            if (npc && !row.npcs.includes(npc)) report('semantic','NPC_ABSENT',cid,'/transition/next')
          }
        }
      }
    }
    if (row.origin && !(rows.get(row.origin)?.choices??rows.get(row.origin)?.replies??[]).includes(id))
      report('semantic','DETACHED_CHOICE',id,'/origin')
    if (row.authority==='party'&&rows.get(row.label)?.audience==='actor')
      report('security','PRIVATE_PARTY_LABEL',id,'/label')
    if (row.start&&rows.get(row.start)?.npc!==id) report('semantic','NPC_START',id,'/start')
    if (row.plan?.kind==='social') {
      if (rows.get(row.plan.start)?.npc!==row.plan.npc) report('semantic','SOCIAL_PARTICIPANT',id,'/plan/start')
      connect(id,row.plan.start,true)
    }
    if (row.triggers) for (const t of row.triggers) {
      const tr=rows.get(t)
      if (tr?.event==='enter'&&tr.subject!==id) report('semantic','TRIGGER_CONTEXT',id,'/triggers')
    }
    if (row.event) {
      if (kind(row.subject)!==(row.event==='enter'?'scene':row.event))
        report('semantic','EVENT_SUBJECT',id,'/subject')
      if (row.event==='enter'&&!rows.get(row.subject)?.triggers.includes(id))
        report('semantic','DETACHED_TRIGGER',id)
      if (row.transition.next.kind==='resume' && row.event==='enter' &&
          rows.get(row.subject)?.choices?.length===0) report('graph','EMPTY_RESUME',id)
      if (!impossible(row.guard)) {
        if (['enter','dialogue','encounter'].includes(row.event))
          connect(row.subject,id,row.repeat==='always')
        else for (const s of p.scenes) if (s.triggers.includes(id)) connect(s.id,id)
      }
    }
  }
  for (const [id] of rows) {
    if (!controls.has(kind(id)) && !['source','origin','review','entry'].includes(kind(id))&&!referenced.has(id))
      report('graph','UNUSED_RECORD',id,'','review')
  }
  // Match exact protected prose even when punctuation/case differs.
  const secrets = new Map<string,Set<string>>()
  const normalize = (s:string)=>s.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
  for (const f of p.facts) link(secrets,normalize(f.meaning),f.id)
  function implies(c:Row,f:string):boolean {
    return c.op==='knows'&&c.fact===f || c.op==='all'&&c.args.some((a:Row)=>implies(a,f)) ||
      c.op==='any'&&c.args.every((a:Row)=>implies(a,f))
  }
  for (const view of p.presentations) {
    for (const text of [view.text,rows.get(view.asset)?.alt]) {
      if (!text) continue
      for (const f of secrets.get(normalize(text))??[])
        if (!implies(view.guard,f)) report('security','UNGUARDED_FACT',view.id,'/text')
    }
    if (impossible(view.guard)) report('graph','IMPOSSIBLE_DISCLOSURE',view.id,'/guard')
    const pending=[view.guard]
    for (const guard of pending) {
      if (guard.args) pending.push(...guard.args)
      if (guard.arg) pending.push(guard.arg)
      if (view.audience==='party'&&rows.get(guard.fact??guard.ref)?.scope==='actor')
        report('security','ACTOR_GUARD',view.id,'/guard')
    }
  }
  if (edges>limits.edges) {
    report('limits','EDGE_LIMIT')
    return finish()
  }
  const priorities=new Set<string>()
  for (const t of p.triggers) {
    const key=[t.event,t.subject,t.priority].join('/')
    if (priorities.has(key)) report('graph','CHECK_TRIGGER_TIE',t.id,'/priority','review')
    priorities.add(key)
  }
  const reached=closure(p.entries.map((e:Row)=>e.scene),graph)
  const canEnd=closure(p.endings.map((e:Row)=>e.id),back)
  for (const [id,row] of rows) {
    if (!controls.has(kind(id))) continue
    if (!reached.has(id)) report('graph','UNREACHABLE',id)
    if ((row.choices||row.replies)&&!graph.get(id)?.size) report('graph','DEAD_END',id)
    if (row.plan?.kind==='social') for (const result of Object.keys(row.plan.exits))
      if (!reached.has(id+'#'+result)) report('graph','UNREACHABLE_EXIT',id,'/plan/exits/'+result)
  }
  for (const scene of p.scenes) {
    if (!canEnd.has(scene.id)) report('graph','TRAPPED_SCENE',scene.id)
    if (!scene.choices.length && !scene.triggers.some((id:string)=>{
      const t=rows.get(id)
      return t?.event==='enter' && t.transition.next.kind!=='resume' && t.guard.op==='always'
    })) report('graph','NO_GUARANTEED_EXIT',scene.id,'','review')
  }
  for (const e of p.entries) if (!canEnd.has(e.scene)) report('graph','NO_ENDING',e.id,'/scene')
  // Topological elimination only on forced execution edges. Player input breaks cycles.
  const degree=new Map<string,number>()
  for (const [a,targets] of automatic) {
    if (!degree.has(a)) degree.set(a,0)
    for (const b of targets) degree.set(b,(degree.get(b)??0)+1)
  }
  const queue=[...degree.keys()].filter(k=>degree.get(k)===0)
  const distance=new Map<string,number>()
  for (const a of queue) for (const b of automatic.get(a)??[]) {
    distance.set(b,Math.max(distance.get(b)??0,(distance.get(a)??0)+1))
    degree.set(b,degree.get(b)!-1)
    if (!degree.get(b)) queue.push(b)
  }
  if (queue.length<degree.size) {
    const id=[...degree.keys()].find(k=>degree.get(k)&&kind(k)==='trigger') ??
      [...degree.keys()].find(k=>degree.get(k))!
    report('graph','AUTOMATIC_CYCLE',id.split('#')[0],'','review')
  }
  for (const [id,n] of distance) if (n>limits.automaticSteps) report('limits','STEP_LIMIT',id.split('#')[0])
  return finish()
}
