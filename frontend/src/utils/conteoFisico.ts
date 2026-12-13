export interface LineaConteoGuardada {
  lineaId: number;
  cantidadContada: number | null;
}

/** Returns line IDs whose visible quantity differs from the persisted count. */
export function obtenerLineasConteoSinGuardar(
  lineas: LineaConteoGuardada[],
  valores: Record<number, string>,
): number[] {
  return lineas.filter((linea) => {
    const raw = valores[linea.lineaId];
    if (raw === undefined || raw.trim() === '') return linea.cantidadContada !== null;
    const cantidad = Number(raw);
    return linea.cantidadContada === null || !Number.isFinite(cantidad) ||
      Math.round(cantidad * 1000) !== cantidad * 1000 ||
      Math.abs(cantidad - linea.cantidadContada) > 0.0000001;
  }).map((linea) => linea.lineaId);
}
