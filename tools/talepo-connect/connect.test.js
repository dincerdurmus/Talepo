import test from 'node:test'
import assert from 'node:assert/strict'
import {session} from './client.js'
import {makeDraft} from './draft.js'
const need='10.000 adet 20×15×5 cm tek renk baskılı kraft kutu'
test('ek alanı reddet',()=>assert.throws(()=>makeDraft({need,history:'x'})))
test('boş talebi reddet',()=>assert.throws(()=>makeDraft({need:'   '})))
test('telefonu engelle',()=>assert.throws(()=>makeDraft({need,details:'0555 123 45 67'})))
test('e-postayı engelle',()=>assert.throws(()=>makeDraft({need,details:'demo@example.org'})))
test('eksik alanları göster',()=>assert.deepEqual(makeDraft({need}).missing,['location','budget']))
const call = (client, fields = {}) => client.callTool({ name: 'preview_request', arguments: { need, ...fields } })
const accept = { action: 'accept', content: { approved: true } }
test('onaylanan alanlar dosyaya aktarılır, yayın aracı yoktur', () => session(async c => {
  assert.deepEqual((await c.listTools()).tools.map(t => t.name), ['preview_request'])
  const fields = { location: 'Zeytinburnu', budget: '50.000 TL' }
  const r = await call(c, fields)
  assert.deepEqual(r.structuredContent, makeDraft({ need, ...fields }))
  assert.deepEqual(JSON.parse(r.content[2].resource.text), r.structuredContent)
  assert.equal(r.structuredContent.canPublish, false)
  assert.equal((await call(c, { need: 'Kahve makinesi' })).structuredContent.data.budget, '')
}, form => {
  assert.equal(form.requestedSchema.properties.approved.default, false)
  assert.ok(form.message.includes('Kahve makinesi') || (form.message.includes(need) && form.message.includes('50.000 TL')))
  return accept
}))
for (const [name, confirm] of Object.entries({
  ret: () => ({ action: 'decline' }),
  iptal: () => ({ action: 'cancel' }),
  işaretsiz: () => ({ action: 'accept', content: { approved: false } }),
  kesinti: () => { throw new Error('offline') },
  desteksiz: undefined
})) test(name + ' durumunda veri dönmez', () => session(async c => {
  const r = await call(c)
  assert.ok(!r.structuredContent)
  assert.equal(r.content.length, 1)
  assert.ok(!JSON.stringify(r).includes(need))
}, confirm))
test('ek alan ve iletişim bilgisi onay ekranına ulaşmaz', async () => {
  let calls = 0
  await session(async c => {
    for (const bad of [{ history: 'sohbet' }, { details: 'test@example.org' }, { need: '    x' }]) {
      assert.equal((await call(c,bad)).isError,true)
    }
  }, () => { calls++; return accept })
  assert.equal(calls,0)
})
