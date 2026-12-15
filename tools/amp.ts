import { readFileSync, writeFileSync, statSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { Ajv2020 } from 'ajv/dist/2020.js'

const read = (path: string) => readFileSync(path)
const json = (path: string) => JSON.parse(read(path).toString())
const dir = 'contracts/amp/1.0.0/'
const limits = json(dir+'test-limits.json')
function readPackage(path: string) {
  const stat = statSync(path)
  assert(stat.isFile() && stat.size <= limits.bytes)
  return read(path)
}
const validate = new Ajv2020({strict:true}).compile(json(dir+'schema.json'))
const hash = (bytes: string) => createHash('sha256').update(bytes).digest('hex')

// Tokenize before conversion so neither duplicate keys nor rounded numbers disappear.
function decode(bytes: Buffer): any {
  assert(bytes.length <= limits.bytes)
  const src = new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes)
  assert([...src].length <= limits.scalars)
  let pos = 0
  function space() { while (/[ \r\n\t]/.test(src[pos] ?? '')) pos++ }
  function take(c: string) {
    space()
    if (src[pos] !== c) return false
    pos++
    return true
  }
  const token = /"(?:[^"\\\x00-\x1f]|\\(?:["\\/bfnrt]|u[\da-fA-F]{4}))*"|true|false|null|0|-?[1-9]\d*/y
  function scalar() {
    space()
    token.lastIndex = pos
    const match = token.exec(src)
    assert(match)
    pos = token.lastIndex
    const value = JSON.parse(match[0])
    if (typeof value === 'string') assert(value.isWellFormed() && [...value].length <= limits.text)
    if (typeof value === 'number') assert(value >= limits.min && value <= limits.max)
    return value
  }
  function value(depth: number): any {
    if (take('{')) {
      assert(depth <= limits.nesting)
      const obj = Object.create(null)
      if (!take('}')) {
        do {
          const key = scalar()
          assert(typeof key === 'string' && !Object.hasOwn(obj,key) && take(':'))
          obj[key] = value(depth+1)
        } while (take(','))
        assert(take('}'))
      }
      return obj
    }
    if (take('[')) {
      assert(depth <= limits.nesting)
      const list = []
      if (!take(']')) {
        do { list.push(value(depth+1)) } while (take(','))
        assert(take(']'))
      }
      return list
    }
    return scalar()
  }
  const result = value(1)
  space()
  assert.equal(pos,src.length)
  return result
}

function canonical(x: any): string {
  if (Array.isArray(x)) return '['+x.map(canonical).join(',')+']'
  if (x === null || typeof x !== 'object') return JSON.stringify(x)
  const keys = Object.keys(x).sort((a,b)=>Buffer.compare(Buffer.from(a),Buffer.from(b)))
  return '{'+keys.map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}'
}
function structure(x: any) {
  if (!validate(x)) throw Error(JSON.stringify(validate.errors?.slice(0,3)))
}
function digest(x: any) {
  const {sha256,...payload} = x
  return hash(canonical(payload))
}
function verify(bytes: Buffer) {
  const x = decode(bytes)
  structure(x)
  assert.equal(x.sha256,digest(x),'digest mismatch')
  assert(bytes.equals(Buffer.from(canonical(x))),'noncanonical file')
  return x
}

const [mode,input,output] = process.argv.slice(2)
if (mode === 'finalize') {
  const x = decode(readPackage(input))
  assert.equal(x.sha256,'0'.repeat(64))
  structure(x)
  x.sha256 = digest(x)
  const bytes = Buffer.from(canonical(x))
  verify(bytes)
  writeFileSync(output,bytes,{flag:'wx',mode:0o600})
  console.log(x.sha256)
} else if (mode === 'verify') {
  console.log(verify(readPackage(input)).sha256)
} else if (mode === 'test') {
  const base = verify(read('tests/amp/sample.json'))
  const counts: Record<string,number> = {positive:1}
  for (const v of json('tests/amp/vectors.json')) {
    const bytes = Buffer.from(v.inputHex,'hex')
    if (v.layer === 'encoding') assert.throws(()=>decode(bytes))
    else {
      const actual = canonical(decode(bytes))
      assert.equal(Buffer.from(actual).toString('hex'),v.expectedHex)
      assert.equal(hash(actual),v.sha256)
    }
    counts[v.layer] = (counts[v.layer] ?? 0)+1
  }
  for (const test of json('tests/amp/cases.json')) {
    if (!['structural','integrity'].includes(test.layer)) continue
    const x = structuredClone(base)
    for (const [path,val] of test.patch) {
      const parts = path.split('/')
      const last = parts.pop()
      const parent = parts.reduce((p:any,k:string)=>p[k],x)
      if (val === null) delete parent[last]
      else parent[last] = val
    }
    if (test.expect === 'accept') {
      structure(x)
      x.sha256 = digest(x)
      verify(Buffer.from(canonical(x)))
      counts.positive++
      continue
    }
    if (test.layer === 'structural') assert.equal(validate(x),false,test.name)
    else {
      structure(x)
      assert.throws(()=>verify(Buffer.from(canonical(x))),/digest mismatch/)
    }
    counts[test.layer] = (counts[test.layer] ?? 0)+1
  }
  assert.throws(()=>decode(Buffer.alloc(limits.bytes+1,32)))
  assert.throws(()=>decode(Buffer.from(' '.repeat(limits.scalars)+'0')))
  assert.throws(()=>decode(Buffer.from(JSON.stringify('a'.repeat(limits.text+1)))))
  const nested = (n: number) => Buffer.from('['.repeat(n)+']'.repeat(n))
  decode(nested(limits.nesting))
  assert.throws(()=>decode(nested(limits.nesting+1)))
  assert.throws(()=>verify(Buffer.from(canonical(base)+'\n')),/noncanonical file/)
  console.log({...counts, limitRejections:4, noncanonicalFile:1})
} else throw Error('Expected test, verify FILE or finalize DRAFT NEW_FILE')
