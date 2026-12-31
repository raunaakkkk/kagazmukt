import {
  env,
  pipeline,
  type ProgressInfo,
} from '@huggingface/transformers'
import assets from '../../models/embedding-assets.json'
import { PROFILE_FIELD_IDS } from '../domain/schema'
import {
  createMatchFieldMetadata,
  isLocalAiEligibleField,
  matchFormFields,
  type MatchFieldMetadata,
  type MatchTargetType,
} from './field-matcher'
import {
  LocalEmbeddingRequestSchema,
  LocalEmbeddingResultSchema,
  PROFILE_FIELD_AI_DESCRIPTIONS,
  type LocalEmbeddingResult,
  type LocalEmbeddingWorkerResponse,
} from './local-embedding'

const READY_MARKER = {
  schemaVersion: assets.schemaVersion,
  modelId: assets.model.id,
  revision: assets.model.revision,
  runtimeVersion: assets.runtime.version,
}
const READY_PATH = '/models/kagazmukt-ai-ready.json'
const EXPECTED_READY_BYTES = new TextEncoder().encode(
  JSON.stringify(READY_MARKER),
)

class ModelAssetError extends Error {
  constructor(readonly code: 'assets-missing' | 'integrity-failed') {
    super(code)
  }
}

let extractor: Awaited<ReturnType<typeof pipeline<'feature-extraction'>>> | null =
  null
let activeRequestId = 0

function progress(
  requestId: number,
  percentage: number | null,
): LocalEmbeddingWorkerResponse {
  return { type: 'progress', requestId, progress: percentage }
}

function assetMap() {
  return new Map(
    assets.assets.map((asset) => [
      `/models/${asset.path}`,
      { size: asset.size, sha256: asset.sha256 },
    ]),
  )
}

async function hashMatches(bytes: ArrayBuffer, expectedSha256: string) {
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  const actual = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('')
  return actual === expectedSha256
}

function installVerifiedFetch() {
  const nativeFetch = self.fetch.bind(self)
  const allowedAssets = assetMap()
  const readyDigest = async () => {
    const digest = await crypto.subtle.digest(
      'SHA-256',
      EXPECTED_READY_BYTES,
    )
    return Array.from(new Uint8Array(digest), (byte) =>
      byte.toString(16).padStart(2, '0'),
    ).join('')
  }

  self.fetch = async (input, init) => {
    const inputUrl =
      typeof input === 'string' || input instanceof URL
        ? input
        : input.url
    const url = new URL(inputUrl, self.location.href)
    if (url.origin !== self.location.origin || url.search !== '') {
      throw new ModelAssetError('assets-missing')
    }

    const readyRequest = url.pathname === READY_PATH
    const expected = readyRequest
      ? {
          size: EXPECTED_READY_BYTES.byteLength,
          sha256: await readyDigest(),
        }
      : allowedAssets.get(url.pathname)
    if (expected === undefined) {
      throw new ModelAssetError('assets-missing')
    }

    const response = await nativeFetch(input, init)
    if (response.status === 404) {
      throw new ModelAssetError('assets-missing')
    }
    if (!response.ok) {
      throw new Error('A local model asset request failed.')
    }

    const bytes = await response.arrayBuffer()
    if (
      bytes.byteLength !== expected.size ||
      !(await hashMatches(bytes, expected.sha256))
    ) {
      throw new ModelAssetError('integrity-failed')
    }
    return new Response(bytes, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    })
  }
  env.fetch = self.fetch
}

function validateVectors(
  rows: unknown[],
  expectedRows: number,
): number[][] {
  if (rows.length !== expectedRows) {
    throw new Error('The local model returned an invalid embedding batch.')
  }
  return rows.map((row) => {
    if (
      !Array.isArray(row) ||
      row.length !== 384 ||
      row.some((value) => typeof value !== 'number' || !Number.isFinite(value))
    ) {
      throw new Error('The local model returned an invalid embedding vector.')
    }
    return row
  })
}

async function loadExtractor(requestId: number) {
  if (extractor !== null) return extractor
  installVerifiedFetch()
  const markerResponse = await self.fetch(
    new URL(READY_PATH, self.location.origin),
  )
  const marker = await markerResponse.json()
  if (
    JSON.stringify(marker) !== JSON.stringify(READY_MARKER)
  ) {
    throw new ModelAssetError('integrity-failed')
  }

  env.allowLocalModels = true
  env.allowRemoteModels = false
  env.localModelPath = '/models/'
  env.useBrowserCache = true
  env.useWasmCache = true
  env.cacheKey = 'kagazmukt-local-ai-assets-v1'
  env.experimental_useCrossOriginStorage = false
  env.useFS = false
  const wasmBackend = env.backends.onnx.wasm
  if (wasmBackend === undefined) {
    throw new Error('The local WASM backend is unavailable.')
  }
  wasmBackend.wasmPaths = {
    mjs: '/models/ort/ort-wasm-simd-threaded.mjs',
    wasm: '/models/ort/ort-wasm-simd-threaded.wasm',
  }
  wasmBackend.numThreads = 1

  extractor = await pipeline(
    'feature-extraction',
    assets.model.id,
    {
      device: 'wasm',
      dtype: 'q8',
      local_files_only: true,
      progress_callback: (info: ProgressInfo) => {
        const percentage =
          info.status === 'progress_total' && Number.isFinite(info.progress)
            ? Math.max(0, Math.min(100, Math.round(info.progress)))
            : null
        self.postMessage(progress(requestId, percentage))
      },
    },
  )
  return extractor
}

async function runEmbedding(requestId: number, inputFields: MatchFieldMetadata[]) {
  const availableKeys = [...PROFILE_FIELD_IDS]
  const matches = matchFormFields({
    fields: inputFields,
    availableKeyNames: availableKeys,
    admissibleFieldTypes: [
      'single-line-text',
      'email',
      'telephone',
      'postal-code',
      'multiline-text',
    ] satisfies MatchTargetType[],
  })
  if (
    inputFields.length === 0 ||
    inputFields.some((field) => {
      const ruleCandidate = matches.find(
        (candidate) => candidate.targetFieldId === field.id,
      )
      return (
        ruleCandidate === undefined ||
        !isLocalAiEligibleField(field, ruleCandidate)
      )
    })
  ) {
    throw new Error('The local model request contains an ineligible field.')
  }

  const activeExtractor = await loadExtractor(requestId)
  const keys = PROFILE_FIELD_IDS.map((key) => ({
    key,
    description: PROFILE_FIELD_AI_DESCRIPTIONS[key],
  }))
  const texts = [
    ...inputFields.map((field) => field.normalizedLabel),
    ...keys.map(({ description }) => description),
  ]
  const output = await activeExtractor(texts, {
    pooling: 'mean',
    normalize: true,
  })
  const rows = validateVectors(
    output.tolist(),
    inputFields.length + keys.length,
  )
  const result: LocalEmbeddingResult = LocalEmbeddingResultSchema.parse({
    fieldVectors: inputFields.map((field, index) => ({
      id: field.id,
      vector: rows[index],
    })),
    keyVectors: keys.map(({ key }, index) => ({
      key,
      vector: rows[inputFields.length + index],
    })),
  })
  self.postMessage({ type: 'success', requestId, result })
}

self.onmessage = (event: MessageEvent<unknown>) => {
  const request = LocalEmbeddingRequestSchema.safeParse(event.data)
  if (!request.success || activeRequestId !== 0) return

  activeRequestId = request.data.requestId
  const requestId = activeRequestId
  void Promise.resolve()
    .then(() =>
      request.data.fields.map((field) => {
        if (field.hasInvisibleCharacters) {
          throw new Error('The local model request contains an ineligible field.')
        }
        const metadata = createMatchFieldMetadata({
          id: field.id,
          label: field.normalizedLabel,
          sectionContext: field.sectionContext,
          fieldType: field.fieldType,
          isVisible: field.isVisible,
          isPrefilled: field.isPrefilled,
          isReadOnly: field.isReadOnly,
          hasContradictoryLabels: field.hasContradictoryLabels,
        })
        if (
          metadata.normalizedLabel !== field.normalizedLabel ||
          metadata.sectionContext !== field.sectionContext
        ) {
          throw new Error('The local model request contains invalid label metadata.')
        }
        return metadata
      }),
    )
    .then((fields) => runEmbedding(requestId, fields))
    .catch((error: unknown) => {
      const code =
        error instanceof ModelAssetError
          ? error.code
          : 'inference-failed'
      const response: LocalEmbeddingWorkerResponse = {
        type: 'error',
        requestId,
        code,
      }
      self.postMessage(response)
    })
    .finally(() => {
      activeRequestId = 0
    })
}
