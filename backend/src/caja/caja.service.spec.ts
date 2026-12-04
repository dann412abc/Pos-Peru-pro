import { BadRequestException } from '@nestjs/common';
import { CajaService } from './caja.service';
import { Caja } from './entities/caja.entity';
import { MetodoPagoEnum } from '../common/enums';

describe('CajaService registrarMovimiento', () => {
  function crearServicio(efectivoVentas: number, saldoInicial = 10, movimientos = 0) {
    const consultas: string[] = [];
    const manager = {
      query: jest.fn(async (sql: string) => {
        consultas.push(sql);
        if (sql.includes('FOR UPDATE OF c')) return [{ id: 3 }];
        if (sql.includes('UNION ALL')) return [{ total: efectivoVentas }];
        return [{ total: movimientos }];
      }),
      getRepository: jest.fn((entity: any) => entity === Caja
        ? { findOne: jest.fn().mockResolvedValue({ saldoInicial }) }
        : { create: jest.fn((value) => value), save: jest.fn().mockImplementation(async (value) => value) }),
    };
    const dataSource = { transaction: jest.fn((fn: (tx: typeof manager) => unknown) => fn(manager)) };
    return { service: new CajaService({} as any, {} as any, dataSource as any), consultas };
  }

  it('incluye ventas antiguas en efectivo sin filas de comprobante_pago', async () => {
    const { service, consultas } = crearServicio(15);
    const result = await service.registrarMovimiento(3, {
      tipo: 'SALIDA', metodoPago: MetodoPagoEnum.EFECTIVO, monto: 25, motivo: 'Pago de servicio',
    } as any, 8, 2, [4]);
    const consultaVentas = consultas.find((sql) => sql.includes('UNION ALL')) || '';

    expect(result).toMatchObject({ cajaId: 3, monto: 25 });
    expect(consultaVentas).toContain('c.total AS monto');
    expect(consultaVentas).toContain("c.metodo_pago = 'EFECTIVO'");
    expect(consultaVentas).toContain('NOT EXISTS (SELECT 1 FROM comprobante_pago');
  });

  it('sigue rechazando una salida que supera el saldo real', async () => {
    const { service } = crearServicio(15);
    await expect(service.registrarMovimiento(3, {
      tipo: 'SALIDA', metodoPago: MetodoPagoEnum.EFECTIVO, monto: 26, motivo: 'Pago de servicio',
    } as any, 8, 2, [4])).rejects.toBeInstanceOf(BadRequestException);
  });
});
