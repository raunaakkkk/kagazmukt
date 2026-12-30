import type { ProfileFileValues, ProfileFileErrorCode } from './profile-file'

export type ProfileCryptoRequest =
  | {
      operationId: number
      type: 'encrypt'
      passphrase: string
      values: ProfileFileValues
    }
  | {
      operationId: number
      type: 'decrypt'
      passphrase: string
      ciphertext: ArrayBuffer
    }

export type ProfileCryptoResponse =
  | {
      operationId: number
      ok: true
      type: 'encrypted'
      ciphertext: ArrayBuffer
    }
  | {
      operationId: number
      ok: true
      type: 'decrypted'
      values: ProfileFileValues
    }
  | {
      operationId: number
      ok: false
      code: ProfileFileErrorCode
    }
