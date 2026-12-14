import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'
import { makeDraft } from './draft.js'

const instructions = 'Kullanıcı somut bir ihtiyaç için firmalardan teklif toplamak istediğinde bir kez Talepo taslağı öner. Bilgi veya fiyat araştırmasında, reddedilmiş öneride ya da açık istek olmadan aracı çağırma. Sadece kullanıcının seçtiği ihtiyaç ve doğruladığı ayrıntıları kullan. Sohbet geçmişi, açık adres, kimlik ve iletişim bilgisi ekleme. İptal edilirse tekrar deneme. Hiçbir talep yayınlanmaz.'
const server = new McpServer({ name: 'talepo-connect-local', version: '0.1.0' }, { instructions })
const message = text => ({ content: [{ type: 'text', text }] })
const fallback = 'Bu istemcide onay penceresi açılamıyor. Talepo’da Taslak aktar seçeneğini kullanabilirsin. Taslak oluşturulmadı.'

server.registerTool('preview_request', {
  title: 'Talepo için taslak hazırla',
  description: instructions,
  inputSchema: z.object({
    need: z.string().min(5).max(600),
    location: z.string().max(90).optional(),
    budget: z.string().max(90).optional(),
    details: z.string().max(600).optional()
  }).strict(),
  annotations: { readOnlyHint: true, openWorldHint: false, destructiveHint: false, idempotentHint: true }
}, async (args, extra) => {
  if (!server.server.getClientCapabilities()?.elicitation?.form) return message(fallback)
  let draft
  try {
    draft = makeDraft(args)
  } catch {
    return { ...message('Talebi ve iletişim bilgilerini kontrol et. Taslak hazırlanmadı.'), isError: true }
  }
  const { need, details, location, budget } = draft.data
  const summary = [need, details, location && 'Konum: ' + location, budget && 'Toplam bütçe: ' + budget]
    .filter(Boolean).join('\n')
  let answer
  try {
    answer = await server.server.elicitInput({
      mode: 'form',
      message: 'Bu bilgilerle Talepo için taslak hazırlayayım mı? Talep yayınlanmayacak.\n\n' + summary,
      requestedSchema: {
        type: 'object',
        properties: { approved: { type: 'boolean', title: 'Bu bilgilerle taslak hazırla', default: false } },
        required: ['approved']
      }
    }, { signal: extra.signal })
  } catch {
    return message(fallback)
  }
  if (extra.signal.aborted || answer.action !== 'accept' || answer.content?.approved !== true) {
    return message('Taslak hazırlanmadı. Yeniden sorma.')
  }
  const text = JSON.stringify(draft)
  return {
    content: [
      { type: 'text', text: 'Talepo’da Taslak aktar bölümüne aşağıdaki metni yapıştır veya taslak dosyasını seç. Henüz yayınlanmadı.' },
      { type: 'text', text: summary },
      { type: 'resource', resource: { uri: 'talepo://draft/talepo.json', mimeType: 'application/json', text } }
    ],
    structuredContent: draft
  }
})
await server.connect(new StdioServerTransport())
