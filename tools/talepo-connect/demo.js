import { session } from './client.js'
import { createInterface } from 'node:readline/promises'
const rl = createInterface({ input: process.stdin, output: process.stdout })
try {
  const need = await rl.question('Neye ihtiyacın var? ')
  const response = await session(c => c.callTool({ name: 'preview_request', arguments: { need } }),
    async form => (await rl.question(form.message + '\nOnaylamak için EVET yaz: ')).trim() === 'EVET'
      ? { action: 'accept', content: { approved: true } } : { action: 'decline' })
  for (const item of response.content) if (item.type === 'text') console.log(item.text)
} finally { rl.close() }
