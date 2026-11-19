const crypto = require('crypto');

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

/**
 * Obtém e valida a chave de criptografia de 32 bytes a partir de ENCRYPTION_KEY (CB-11).
 * @returns {Buffer}
 */
function obterChaveCriptografia() {
  const rawKey = process.env.ENCRYPTION_KEY;
  if (!rawKey) {
    throw new Error(
      'Configuração crítica ausente: a variável de ambiente ENCRYPTION_KEY não foi definida.'
    );
  }

  let keyBuffer;
  if (/^[0-9a-fA-F]{64}$/.test(rawKey)) {
    keyBuffer = Buffer.from(rawKey, 'hex');
  } else {
    keyBuffer = Buffer.from(rawKey, 'utf-8');
  }

  if (keyBuffer.length !== 32) {
    throw new Error(
      'Configuração crítica inválida: ENCRYPTION_KEY deve possuir exatamente 32 bytes (ou 64 caracteres hexadecimais).'
    );
  }

  return keyBuffer;
}

/**
 * Cifra um Buffer com AES-256-GCM.
 * Formato de retorno: [iv (12 bytes) | authTag (16 bytes) | conteúdo cifrado]
 * @param {Buffer} bufferClaro
 * @returns {Buffer}
 */
function cifrarArquivo(bufferClaro) {
  if (!Buffer.isBuffer(bufferClaro)) {
    throw new Error('O conteúdo a ser cifrado deve ser um Buffer válido.');
  }

  const key = obterChaveCriptografia();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  const encrypted = Buffer.concat([cipher.update(bufferClaro), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return Buffer.concat([iv, authTag, encrypted]);
}

/**
 * Decifra um Buffer previamente cifrado com AES-256-GCM.
 * @param {Buffer} bufferCifrado
 * @returns {Buffer}
 */
function decifrarArquivo(bufferCifrado) {
  if (
    !Buffer.isBuffer(bufferCifrado) ||
    bufferCifrado.length <= IV_LENGTH + AUTH_TAG_LENGTH
  ) {
    throw new Error('Conteúdo cifrado inválido ou corrompido.');
  }

  const key = obterChaveCriptografia();
  const iv = bufferCifrado.subarray(0, IV_LENGTH);
  const authTag = bufferCifrado.subarray(IV_LENGTH, IV_LENGTH + AUTH_TAG_LENGTH);
  const encryptedText = bufferCifrado.subarray(IV_LENGTH + AUTH_TAG_LENGTH);

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  return Buffer.concat([decipher.update(encryptedText), decipher.final()]);
}

module.exports = {
  obterChaveCriptografia,
  cifrarArquivo,
  decifrarArquivo
};
