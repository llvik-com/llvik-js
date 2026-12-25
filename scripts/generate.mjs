import { readFile, writeFile } from 'node:fs/promises'

const contract = await readFile(
  new URL(import.meta.resolve('@llvik/api-core/openapi.yaml')),
)
if (process.argv.includes('--check')) {
  if (!contract.equals(await readFile('openapi.yaml')))
    throw Error('Run npm run generate after updating @llvik/api-core')
} else await writeFile('openapi.yaml', contract)
