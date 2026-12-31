import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  PROFILE_FIELD_IDS,
  type ProfileFieldId,
} from '../domain/schema'
import {
  createMatchFieldMetadata,
  matchFormFields,
  type MatchTargetType,
  type MatchFieldMetadata,
} from './field-matcher'
import type {
  LocalEmbeddingRequest,
  LocalEmbeddingWorkerResponse,
} from './local-embedding'
import { useLocalEmbedding } from './useLocalEmbedding'

const admissibleFieldTypes: MatchTargetType[] = [
  'single-line-text',
  'email',
  'telephone',
  'postal-code',
  'multiline-text',
]

class MockWorker {
  static instances: MockWorker[] = []
  onmessage: ((event: MessageEvent<LocalEmbeddingWorkerResponse>) => void) | null = null
  onerror: (() => void) | null = null
  onmessageerror: (() => void) | null = null
  terminated = false
  request: LocalEmbeddingRequest | undefined

  constructor() {
    MockWorker.instances.push(this)
  }

  postMessage(message: LocalEmbeddingRequest) {
    this.request = message
  }

  terminate() {
    this.terminated = true
  }

  reply(data: unknown) {
    this.onmessage?.({ data } as MessageEvent<LocalEmbeddingWorkerResponse>)
  }
}

function createField(): MatchFieldMetadata {
  return createMatchFieldMetadata({
    id: 'ai-test-email',
    label: 'Preferred e-mail for correspondence',
    sectionContext: 'contact',
    fieldType: 'single-line-text',
    isVisible: true,
    isPrefilled: false,
    isReadOnly: false,
  })
}

function createRules(field: MatchFieldMetadata) {
  return matchFormFields({
    fields: [field],
    availableKeyNames: [...PROFILE_FIELD_IDS],
    admissibleFieldTypes,
  })
}

function createResult(fieldId: string) {
  const fieldVector = Array.from({ length: 384 }, (_, index) =>
    index === 0 ? 1 : 0,
  )
  const keyVectors = PROFILE_FIELD_IDS.map((key: ProfileFieldId) => ({
    key,
    vector: Array.from({ length: 384 }, (_, index) =>
      key === 'email' && index === 0
        ? 1
        : key === 'fullName' && index === 1
          ? 1
          : 0,
    ),
  }))
  return { fieldVectors: [{ id: fieldId, vector: fieldVector }], keyVectors }
}

afterEach(() => {
  MockWorker.instances = []
  vi.unstubAllGlobals()
})

describe('useLocalEmbedding', () => {
  it('terminates on cancel and permits a retry without retaining stale worker state', async () => {
    vi.stubGlobal('Worker', MockWorker)
    const { result } = renderHook(() => useLocalEmbedding())
    const field = createField()
    const rules = createRules(field)

    let cancelledRequest: Promise<unknown>
    act(() => {
      cancelledRequest = result.current.run([field], rules)
    })
    const cancelledWorker = MockWorker.instances[0]
    expect(cancelledWorker?.request?.fields[0]?.normalizedLabel).toBe(
      'preferred e mail for correspondence',
    )
    expect(cancelledWorker?.request?.fields[0]).not.toHaveProperty('value')

    act(() => result.current.cancel())
    await expect(cancelledRequest!).resolves.toBeNull()
    expect(cancelledWorker?.terminated).toBe(true)
    expect(result.current.state.phase).toBe('cancelled')

    let retryRequest: Promise<unknown>
    act(() => {
      retryRequest = result.current.run([field], rules)
    })
    const retryWorker = MockWorker.instances[1]
    const retryData = retryWorker?.request
    if (retryWorker === undefined || retryData === undefined) {
      throw new Error('Expected the retry worker to receive a request.')
    }

    act(() => {
      retryWorker.reply({
        type: 'success',
        requestId: retryData.requestId,
        result: createResult(field.id),
      })
    })
    await expect(retryRequest!).resolves.toMatchObject({
      fieldVectors: [{ id: field.id }],
    })
    expect(result.current.state.phase).toBe('ready')
  })

  it('fails closed on a malformed worker result and allows another retry', async () => {
    vi.stubGlobal('Worker', MockWorker)
    const { result } = renderHook(() => useLocalEmbedding())
    const field = createField()
    const rules = createRules(field)

    let failedRequest: Promise<unknown>
    act(() => {
      failedRequest = result.current.run([field], rules)
    })
    const failedWorker = MockWorker.instances[0]
    const failedData = failedWorker?.request
    if (failedWorker === undefined || failedData === undefined) {
      throw new Error('Expected the initial worker to receive a request.')
    }
    act(() => {
      failedWorker.reply({
        type: 'success',
        requestId: failedData.requestId,
        result: { unexpected: 'untrusted' },
      })
    })
    await expect(failedRequest!).resolves.toBeNull()
    expect(result.current.state.phase).toBe('error')
    expect(failedWorker.terminated).toBe(true)

    let retryRequest: Promise<unknown>
    act(() => {
      retryRequest = result.current.run([field], rules)
    })
    expect(MockWorker.instances).toHaveLength(2)
    act(() => result.current.cancel())
    await expect(retryRequest!).resolves.toBeNull()
  })
})
