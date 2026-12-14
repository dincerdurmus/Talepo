import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { ElicitRequestSchema } from '@modelcontextprotocol/sdk/types.js'
import { fileURLToPath } from 'node:url'

export async function session(fn, confirm) {
  const client = new Client({ name: 'talepo-local-review', version: '0.1.0' }, {
    capabilities: confirm ? { elicitation: { form: {} } } : {}
  })
  if (confirm) client.setRequestHandler(ElicitRequestSchema, req => confirm(req.params))
  await client.connect(new StdioClientTransport({
    command: process.execPath, args: [fileURLToPath(new URL('./server.js', import.meta.url))]
  }))
  try { return await fn(client) } finally { await client.close() }
}
