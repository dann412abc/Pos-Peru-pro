export type CryptoUuidProvider = Pick<Crypto, 'randomUUID'>;

/** Creates an operation key on secure and older browser contexts. */
export function crearClaveIdempotente(prefijo: string, cryptoApi: CryptoUuidProvider | undefined = globalThis.crypto): string {
  const uuid = cryptoApi?.randomUUID?.();
  if (uuid) return `${prefijo}-${uuid}`;
  return `${prefijo}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
