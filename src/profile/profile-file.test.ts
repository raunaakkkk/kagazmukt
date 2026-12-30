import { describe, expect, it } from 'vitest'
import {
  decodeProfileFilePayload,
  decryptProfileFile,
  encodeProfileFilePayload,
  encryptProfileFile,
  MAX_ENCRYPTED_PROFILE_FILE_BYTES,
  MAX_PROFILE_FILE_PLAINTEXT_BYTES,
  parseProfileFilePayload,
  ProfileFileError,
  PROFILE_FILE_FORMAT,
  PROFILE_FILE_VERSION,
} from './profile-file'

const syntheticValues = {
  fullName: 'Élodie D’Arcy - आद्या शर्मा',
  phone: '0091 09876543210',
  postalCode: '001234',
}
const testPassphrase = 'amber-river-paper-kite-lantern-4729'

function expectProfileFileError(
  action: () => unknown,
  code: ProfileFileError['code'],
) {
  try {
    action()
  } catch (error) {
    if (!(error instanceof ProfileFileError)) {
      throw error
    }
    expect(error.code).toBe(code)
    return
  }
  throw new Error('Expected a profile file error.')
}

describe('encrypted profile file', () => {
  it('round-trips only profile values through the real age library', async () => {
    const ciphertext = await encryptProfileFile(syntheticValues, testPassphrase)
    const ciphertextText = new TextDecoder().decode(ciphertext)

    expect(ciphertext.byteLength).toBeLessThan(MAX_ENCRYPTED_PROFILE_FILE_BYTES)
    expect(ciphertextText).toContain('age-encryption.org/v1')
    expect(ciphertextText.slice(0, 100)).toMatch(
      /-> scrypt [A-Za-z0-9+/]{22} 18\n/,
    )
    expect(ciphertextText).not.toContain(syntheticValues.fullName)
    expect(ciphertextText).not.toContain(syntheticValues.phone)
    await expect(
      decryptProfileFile(ciphertext, testPassphrase),
    ).resolves.toEqual(syntheticValues)
  })

  it('rejects a wrong passphrase without exposing the library error', async () => {
    const ciphertext = await encryptProfileFile(syntheticValues, testPassphrase)

    await expect(
      decryptProfileFile(ciphertext, 'wrong fictional passphrase'),
    ).rejects.toMatchObject({ code: 'decrypt-failed' })
  })

  it('rejects oversized ciphertext before parsing or decryption', async () => {
    await expect(
      decryptProfileFile(
        new Uint8Array(MAX_ENCRYPTED_PROFILE_FILE_BYTES + 1),
        testPassphrase,
      ),
    ).rejects.toMatchObject({ code: 'file-too-large' })
  })

  it('rejects an age file that requests a higher scrypt work factor', async () => {
    const ciphertext = await encryptProfileFile(syntheticValues, testPassphrase)
    const headerEnd = ciphertext.indexOf(0x0a, ciphertext.indexOf(0x0a) + 1)
    const headerLine = new TextDecoder().decode(ciphertext.slice(0, headerEnd + 1))
    const changedHeader = new TextEncoder().encode(headerLine.replace(' 18\n', ' 19\n'))
    const changedFile = new Uint8Array(
      changedHeader.byteLength + ciphertext.byteLength - headerEnd - 1,
    )
    changedFile.set(changedHeader)
    changedFile.set(ciphertext.slice(headerEnd + 1), changedHeader.byteLength)

    await expect(
      decryptProfileFile(changedFile, testPassphrase),
    ).rejects.toMatchObject({ code: 'unsupported-file' })
  })

  it('rejects unknown keys and unsupported profile versions', () => {
    expectProfileFileError(
      () =>
        encodeProfileFilePayload({
          ...syntheticValues,
          password: 'not allowed',
        }),
      'invalid-profile',
    )
    expectProfileFileError(
      () =>
        parseProfileFilePayload({
          format: PROFILE_FILE_FORMAT,
          version: PROFILE_FILE_VERSION + 1,
          values: {},
        }),
      'unsupported-version',
    )
    expectProfileFileError(
      () =>
        parseProfileFilePayload({
          format: PROFILE_FILE_FORMAT,
          version: PROFILE_FILE_VERSION,
          values: syntheticValues,
          reviewHistory: [],
        }),
      'invalid-profile',
    )
  })

  it('rejects oversized and unsupported-version decrypted payloads', () => {
    expectProfileFileError(
      () =>
        decodeProfileFilePayload(
          new Uint8Array(MAX_PROFILE_FILE_PLAINTEXT_BYTES + 1),
        ),
      'invalid-profile',
    )
    expectProfileFileError(
      () =>
        decodeProfileFilePayload(
          new TextEncoder().encode(
            JSON.stringify({
              format: PROFILE_FILE_FORMAT,
              version: PROFILE_FILE_VERSION + 1,
              values: {},
            }),
          ),
        ),
      'unsupported-version',
    )
  })
})
