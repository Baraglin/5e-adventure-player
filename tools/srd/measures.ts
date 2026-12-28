import assert from 'node:assert/strict'
export function quantity(value:unknown){
  if(value==='—') return 0
  const raw=String(value)
  assert(/^\d+(,\d{3})*$/.test(raw))
  const n=Number(raw.replaceAll(',',''))
  assert(Number.isSafeInteger(n)&&n<=100000)
  return n
}
export function pounds(value:unknown){
  if(value==='—') return 0
  const match=/^([\d,]+) lb\.$/.exec(String(value))
  assert(match)
  return quantity(match[1])
}
export function money(value:unknown){
  const m=/^([\d,]+) (gp|sp|cp)$/i.exec(String(value))
  assert(m)
  return {currency:m[2].toLowerCase() as 'gp'|'sp'|'cp',amount:quantity(m[1])}
}
