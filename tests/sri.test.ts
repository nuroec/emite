import { describe, expect, it } from 'vitest';
import {
  calcularDigitoVerificadorModulo11,
  parsearClaveAcceso,
  redondearSri,
  validarClaveAcceso,
  validarIdentificacionEcuador,
} from '../src/sri.js';

function construirBasePorResiduo(residuoObjetivo: number): string {
  for (let i = 0; i < 20; i += 1) {
    const sec = String(i).padStart(9, '0');
    const base = `101220260117932128600012001001${sec}123456781`;
    let factor = 2;
    let suma = 0;
    for (let idx = base.length - 1; idx >= 0; idx -= 1) {
      suma += (base.charCodeAt(idx) - 48) * factor;
      factor = factor === 7 ? 2 : factor + 1;
    }
    if (suma % 11 === residuoObjetivo) {
      return base;
    }
  }
  throw new Error(`No se encontro base para residuo ${residuoObjetivo}`);
}

describe('Utilidades locales SRI Ecuador (@emite-ec/sdk/sri)', () => {
  it('calcula y valida Modulo 11 incluyendo casos borde residuo 0 (->0) y residuo 1 (->1)', () => {
    const baseRes0 = construirBasePorResiduo(0);
    expect(calcularDigitoVerificadorModulo11(baseRes0)).toBe(0);
    const claveRes0 = `${baseRes0}0`;
    expect(validarClaveAcceso(claveRes0)).toBe(true);

    const baseRes1 = construirBasePorResiduo(1);
    expect(calcularDigitoVerificadorModulo11(baseRes1)).toBe(1);
    const claveRes1 = `${baseRes1}1`;
    expect(validarClaveAcceso(claveRes1)).toBe(true);

    // Alterar ultimo digito invalida la clave
    const alterada = `${baseRes1}2`;
    expect(validarClaveAcceso(alterada)).toBe(false);
    expect(validarClaveAcceso('12345')).toBe(false);
    expect(validarClaveAcceso(`32122026${claveRes1.slice(8)}`)).toBe(false);
  });

  it('decodifica todos los segmentos de una clave de acceso de 49 digitos', () => {
    const base = construirBasePorResiduo(3);
    const dv = calcularDigitoVerificadorModulo11(base);
    const clave = `${base}${dv}`;

    const parsed = parsearClaveAcceso(clave);
    expect(parsed.valida).toBe(true);
    expect(parsed.fechaEmision).toBe('2026-12-10');
    expect(parsed.tipoComprobante).toBe('01');
    expect(parsed.tipoComprobanteNombre).toBe('Factura');
    expect(parsed.rucEmisor).toBe('1793212860001');
    expect(parsed.ambiente).toBe(2);
    expect(parsed.ambienteNombre).toBe('PRODUCCION');
    expect(parsed.serie).toBe('001-001');
    expect(parsed.digitoVerificador).toBe(dv);
  });

  it('valida cedula, RUC natural, RUC sociedad privada (9), RUC publico (6) y consumidor final', () => {
    expect(validarIdentificacionEcuador('9999999999999')).toEqual({
      valida: true,
      tipo: 'CONSUMIDOR_FINAL',
      validacionLocal: true,
    });

    // Cedula ecuatoriana valida (Pichincha 17, 1710034065)
    expect(validarIdentificacionEcuador('1710034065').valida).toBe(true);
    expect(validarIdentificacionEcuador('1710034065').tipo).toBe('CEDULA');
    expect(validarIdentificacionEcuador('1710034066').valida).toBe(false);

    // RUC natural valido terminado en 001 e invalido en 000
    expect(validarIdentificacionEcuador('1710034065001')).toMatchObject({ valida: true, tipo: 'RUC_NATURAL' });
    expect(validarIdentificacionEcuador('1710034065000').valida).toBe(false);

    // RUC sociedad privada clasico (Modulo 11 valido: 1790016919001) y S.A.S. moderno (1793212860001)
    expect(validarIdentificacionEcuador('1790016919001')).toEqual({
      valida: true,
      tipo: 'RUC_PRIVADA',
      modulo11LegadoValido: true,
      validacionLocal: true,
    });
    expect(validarIdentificacionEcuador('1793212860001')).toEqual({
      valida: true,
      tipo: 'RUC_PRIVADA',
      modulo11LegadoValido: false,
      validacionLocal: true,
    });
    expect(validarIdentificacionEcuador('1793212860000')).toMatchObject({
      valida: false,
      tipo: 'RUC_PRIVADA',
    });

    // RUC sector publico clasico (Modulo 11 valido: 1760001550001) y moderno estructural
    expect(validarIdentificacionEcuador('1760001550001')).toEqual({
      valida: true,
      tipo: 'RUC_PUBLICO',
      modulo11LegadoValido: true,
      validacionLocal: true,
    });
    expect(validarIdentificacionEcuador('1760001560001')).toEqual({
      valida: true,
      tipo: 'RUC_PUBLICO',
      modulo11LegadoValido: false,
      validacionLocal: true,
    });
    expect(validarIdentificacionEcuador('1760001550000').valida).toBe(false);

    // Provincia invalida, digitos repetidos, longitud y caracteres no numericos
    expect(validarIdentificacionEcuador('9910034065').valida).toBe(false);
    expect(validarIdentificacionEcuador('9993212860001').valida).toBe(false);
    expect(validarIdentificacionEcuador('2222222222').valida).toBe(false);
    expect(validarIdentificacionEcuador('179321286000').valida).toBe(false);
    expect(validarIdentificacionEcuador('17932128600A1').valida).toBe(false);
  });

  it('aplica redondeo HALF_UP sin sesgo de punto flotante IEEE-754', () => {
    expect(redondearSri(1.005, 2)).toBe(1.01);
    expect(redondearSri(2.675, 2)).toBe(2.68);
    expect(redondearSri(-1.005, 2)).toBe(-1.01);
    expect(redondearSri(10.124, 2)).toBe(10.12);
    expect(redondearSri(1.2345675, 6)).toBe(1.234568);
  });
});
