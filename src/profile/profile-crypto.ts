import { z } from 'zod'
import { ProfileValuesSchema } from '../domain/schema'
import type {
  ProfileCryptoRequest,
  ProfileCryptoResponse,
} from './profile-crypto-messages'
import {
  MAX_ENCRYPTED_PROFILE_FILE_BYTES,
  ProfileFileError,
  type ProfileFileErrorCode,
  type ProfileFileValues,
} from './profile-file'

const WorkerResponseSchema = z.union([
  z
    .object({
      operationId: z.number().int().positive(),
      ok: z.literal(true),
      type: z.literal('encrypted'),
      ciphertext: z
        .instanceof(ArrayBuffer)
        .refine((ciphertext) => ciphertext.byteLength <= MAX_ENCRYPTED_PROFILE_FILE_BYTES),
    })
    .strict(),
  z
    .object({
      operationId: z.number().int().positive(),
      ok: z.literal(true),
      type: z.literal('decrypted'),
      values: ProfileValuesSchema,
    })
    .strict(),
  z
    .object({
      operationId: z.number().int().positive(),
      ok: z.literal(false),
      code: z.enum([
        'file-too-large',
        'unsupported-file',
        'unsupported-version',
        'decrypt-failed',
        'invalid-profile',
        'operation-failed',
      ]),
    })
    .strict(),
])

export type ProfileCryptoResult =
  | { type: 'encrypted'; ciphertext: ArrayBuffer }
  | { type: 'decrypted'; values: ProfileFileValues }

export interface ActiveProfileCryptoOperation {
  promise: Promise<ProfileCryptoResult>
  cancel: () => void
}

export class ProfileCryptoCancelledError extends Error {
  constructor() {
    super('Profile operation cancelled.')
    this.name = 'ProfileCryptoCancelledError'
  }
}

let nextOperationId = 0

export function startProfileCryptoOperation(
  request:
    | Omit<Extract<ProfileCryptoRequest, { type: 'encrypt' }>, 'operationId'>
    | Omit<Extract<ProfileCryptoRequest, { type: 'decrypt' }>, 'operationId'>,
): ActiveProfileCryptoOperation {
  const operationId = ++nextOperationId
  const worker = new Worker(
    new URL('./profile-crypto.worker.ts', import.meta.url),
    { type: 'module' },
  )
  let settled = false
  let resolvePromise: (result: ProfileCryptoResult) => void = () => {}
  let rejectPromise: (error: Error) => void = () => {}

  const promise = new Promise<ProfileCryptoResult>((resolve, reject) => {
    resolvePromise = resolve
    rejectPromise = reject
  })

  const finishWithError = (code: ProfileFileErrorCode) => {
    if (settled) return
    settled = true
    worker.terminate()
    rejectPromise(new ProfileFileError(code))
  }

  worker.onmessage = (event: MessageEvent<ProfileCryptoResponse>) => {
    const parsed = WorkerResponseSchema.safeParse(event.data)
    if (!parsed.success || parsed.data.operationId !== operationId) {
      finishWithError('operation-failed')
      return
    }

    settled = true
    worker.terminate()
    if (!parsed.data.ok) {
      rejectPromise(new ProfileFileError(parsed.data.code))
      return
    }
    if (parsed.data.type === 'encrypted') {
      resolvePromise({
        type: 'encrypted',
        ciphertext: parsed.data.ciphertext,
      })
    } else {
      resolvePromise({ type: 'decrypted', values: parsed.data.values })
    }
  }
  worker.onerror = () => finishWithError('operation-failed')
  worker.onmessageerror = () => finishWithError('operation-failed')

  try {
    const fullRequest: ProfileCryptoRequest = { ...request, operationId }
    if (fullRequest.type === 'decrypt') {
      worker.postMessage(fullRequest, [fullRequest.ciphertext])
    } else {
      worker.postMessage(fullRequest)
    }
  } catch {
    finishWithError('operation-failed')
  }

  return {
    promise,
    cancel: () => {
      if (settled) return
      settled = true
      worker.terminate()
      rejectPromise(new ProfileCryptoCancelledError())
    },
  }
}
