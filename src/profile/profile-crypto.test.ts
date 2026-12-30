import { afterEach, expect, it, vi } from 'vitest'
import {
  ProfileCryptoCancelledError,
  startProfileCryptoOperation,
} from './profile-crypto'
import type { ProfileCryptoRequest } from './profile-crypto-messages'

const workers: FakeWorker[] = []

class FakeWorker {
  onmessage: ((event: MessageEvent) => void) | null = null
  onerror: ((event: ErrorEvent) => void) | null = null
  onmessageerror: ((event: MessageEvent) => void) | null = null
  terminated = false
  posted: ProfileCryptoRequest | undefined

  constructor() {
    workers.push(this)
  }

  postMessage(message: ProfileCryptoRequest) {
    this.posted = message
  }

  terminate() {
    this.terminated = true
  }

  respond(data: unknown) {
    this.onmessage?.(new MessageEvent('message', { data }))
  }
}

afterEach(() => {
  workers.splice(0)
  vi.unstubAllGlobals()
})

it('terminates the dedicated worker and rejects when an operation is cancelled', async () => {
  vi.stubGlobal('Worker', FakeWorker)
  const operation = startProfileCryptoOperation({
    type: 'encrypt',
    passphrase: 'synthetic passphrase that is long enough',
    values: { fullName: 'Fictional Applicant' },
  })

  const worker = workers[0]
  expect(worker).toBeDefined()
  operation.cancel()

  await expect(operation.promise).rejects.toBeInstanceOf(
    ProfileCryptoCancelledError,
  )
  expect(worker?.terminated).toBe(true)
})

it('rejects malformed or mismatched worker responses', async () => {
  vi.stubGlobal('Worker', FakeWorker)
  const operation = startProfileCryptoOperation({
    type: 'encrypt',
    passphrase: 'synthetic passphrase that is long enough',
    values: { fullName: 'Fictional Applicant' },
  })
  const worker = workers[0]
  const request = worker?.posted
  if (!request) throw new Error('Expected the worker request.')

  worker?.respond({
    operationId: request.operationId + 1,
    ok: true,
    type: 'encrypted',
    ciphertext: new ArrayBuffer(8),
  })

  await expect(operation.promise).rejects.toMatchObject({
    code: 'operation-failed',
  })
  expect(worker?.terminated).toBe(true)
})
