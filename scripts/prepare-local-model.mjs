import { createHash } from 'node:crypto'
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
if (resolve(process.cwd()) !== projectRoot) {
  throw new Error('Run model preparation from the KagazMukt project root.')
}

const manifestPath = resolve(projectRoot, 'models', 'embedding-assets.json')
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
const publicRoot = resolve(projectRoot, 'public', 'models')
const readyPath = resolve(publicRoot, 'kagazmukt-ai-ready.json')
const readyContents = JSON.stringify({
  schemaVersion: manifest.schemaVersion,
  modelId: manifest.model.id,
  revision: manifest.model.revision,
  runtimeVersion: manifest.runtime.version,
})

function assertSafeRelativePath(path) {
  if (
    typeof path !== 'string' ||
    path.length === 0 ||
    isAbsolute(path) ||
    path.split(/[\\/]/).some((part) => part === '' || part === '.' || part === '..')
  ) {
    throw new Error('The local model manifest contains an unsafe path.')
  }
}

function digest(buffer) {
  return createHash('sha256').update(buffer).digest('hex')
}

function verifyBytes(asset, buffer) {
  return buffer.byteLength === asset.size && digest(buffer) === asset.sha256
}

function isApprovedRedirect(url) {
  const hostname = url.hostname.toLowerCase()
  return (
    url.protocol === 'https:' &&
    (hostname === 'huggingface.co' ||
      hostname.endsWith('.huggingface.co') ||
      hostname.endsWith('.hf.co'))
  )
}

async function verifyInstalledPackage(packageName, expectedVersion) {
  const packagePath = resolve(
    projectRoot,
    'node_modules',
    packageName,
    'package.json',
  )
  const installed = JSON.parse(await readFile(packagePath, 'utf8'))
  if (installed.version !== expectedVersion) {
    throw new Error(`Expected ${packageName}@${expectedVersion}.`)
  }
}

async function downloadModelAsset(asset, destination) {
  const source = new URL(asset.url)
  if (
    source.origin !== manifest.model.origin ||
    !source.pathname.includes(`/resolve/${manifest.model.revision}/`) ||
    source.pathname.split('/').pop() !== destination.split(/[\\/]/).pop()
  ) {
    throw new Error(`The pinned source for ${asset.path} is invalid.`)
  }

  const response = await fetch(source, {
    redirect: 'follow',
    signal: AbortSignal.timeout(120_000),
  })
  if (!response.ok || !isApprovedRedirect(new URL(response.url))) {
    throw new Error(`The approved model source is unavailable for ${asset.path}.`)
  }

  const declaredSize = Number(response.headers.get('content-length'))
  if (Number.isFinite(declaredSize) && declaredSize > 0 && declaredSize !== asset.size) {
    throw new Error(`The downloaded size is not approved for ${asset.path}.`)
  }

  const reader = response.body?.getReader()
  if (reader === undefined) {
    throw new Error(`The approved model source returned no body for ${asset.path}.`)
  }
  const chunks = []
  let downloadedBytes = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    downloadedBytes += value.byteLength
    if (downloadedBytes > asset.size) {
      await reader.cancel()
      throw new Error(`The downloaded asset exceeded its approved size: ${asset.path}.`)
    }
    chunks.push(Buffer.from(value))
  }
  const buffer = Buffer.concat(chunks, downloadedBytes)
  if (!verifyBytes(asset, buffer)) {
    throw new Error(`The downloaded integrity check failed for ${asset.path}.`)
  }
  return buffer
}

async function prepareAsset(asset) {
  assertSafeRelativePath(asset.path)
  const destination = resolve(publicRoot, asset.path)
  if (!destination.startsWith(`${publicRoot}${sep}`)) {
    throw new Error('The local model manifest path escaped the output folder.')
  }
  await mkdir(dirname(destination), { recursive: true })

  if (asset.source === 'runtime') {
    assertSafeRelativePath(asset.packagePath)
    const sourcePath = resolve(projectRoot, asset.packagePath)
    if (!sourcePath.startsWith(`${resolve(projectRoot, 'node_modules')}${sep}`)) {
      throw new Error(`The runtime asset source is not an installed package file.`)
    }
    await verifyInstalledPackage(
      manifest.runtime.package,
      manifest.runtime.version,
    )
    await verifyInstalledPackage(
      manifest.transformers.package,
      manifest.transformers.version,
    )
    const sourceBuffer = await readFile(sourcePath)
    if (!verifyBytes(asset, sourceBuffer)) {
      throw new Error(`The installed runtime asset failed integrity checks: ${asset.path}.`)
    }
    return sourceBuffer
  }

  if (asset.source !== 'model') {
    throw new Error(`The local model manifest source is not approved: ${asset.path}.`)
  }
  return downloadModelAsset(asset, destination)
}

await rm(readyPath, { force: true })
await mkdir(publicRoot, { recursive: true })

for (const asset of manifest.assets) {
  const destination = resolve(publicRoot, asset.path)
  const temporary = `${destination}.verified-tmp`
  await rm(temporary, { force: true })
  try {
    const bytes = await prepareAsset(asset)
    await writeFile(temporary, bytes, { flag: 'wx' })
    await rename(temporary, destination)
    const result = await stat(destination)
    const preparedBytes = await readFile(destination)
    if (result.size !== asset.size || !verifyBytes(asset, preparedBytes)) {
      throw new Error(`The prepared asset integrity check failed: ${asset.path}.`)
    }
    process.stdout.write(`Verified ${asset.path} (${asset.size} bytes)\n`)
  } catch (error) {
    await rm(temporary, { force: true })
    throw error
  }
}

await writeFile(readyPath, readyContents, { encoding: 'utf8', flag: 'w' })
process.stdout.write('Local model assets are ready for explicit on-device use.\n')
