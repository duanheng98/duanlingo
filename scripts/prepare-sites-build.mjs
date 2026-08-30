import { cp, mkdir, readdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const projectRoot = resolve(import.meta.dirname, '..')
const distRoot = resolve(projectRoot, 'dist')
const clientRoot = resolve(distRoot, 'client')
const serverRoot = resolve(distRoot, 'server')
const metadataRoot = resolve(distRoot, '.openai')

await mkdir(clientRoot, { recursive: true })
await mkdir(serverRoot, { recursive: true })
await mkdir(metadataRoot, { recursive: true })

for (const entry of await readdir(distRoot, { withFileTypes: true })) {
  if (entry.name === 'client' || entry.name === 'server' || entry.name === '.openai') continue
  await cp(resolve(distRoot, entry.name), resolve(clientRoot, entry.name), { recursive: true })
}

await cp(
  resolve(projectRoot, '.openai', 'hosting.json'),
  resolve(metadataRoot, 'hosting.json'),
)

const workerSource = `const worker = {
  async fetch(request, env) {
    const response = await env.ASSETS.fetch(request)
    if (response.status !== 404 || !['GET', 'HEAD'].includes(request.method)) return response

    const acceptsHtml = (request.headers.get('accept') || '').includes('text/html')
    if (!acceptsHtml) return response

    const indexUrl = new URL('/index.html', request.url)
    return env.ASSETS.fetch(new Request(indexUrl, request))
  },
}

export default worker
`

await writeFile(resolve(serverRoot, 'index.js'), workerSource)

