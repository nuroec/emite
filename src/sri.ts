import type { AmbienteSri } from './types/api.js';

const NOMBRES_COMPROBANTE: Record<string, string> = {
  '01': 'Factura',
  '03': 'Liquidacion de Compra',
  '04': 'Nota de Credito',
  '05': 'Nota de Debito',
  '06': 'Guia de Remision',
  '07': 'Comprobante de Retencion',
};

export interface ClaveAccesoParseada {
  claveAcceso: string;
  valida: boolean;
  fechaEmision: string;
  fechaEmisionRaw: string;
  tipoComprobante: string;
  tipoComprobanteNombre: string;
  rucEmisor: string;
  ambiente: AmbienteSri;
  ambienteNombre: 'PRUEBAS' | 'PRODUCCION';
  establecimiento: string;
  puntoEmision: string;
  serie: string;
  secuencial: string;
  numeroComprobante: string;
  codigoNumerico: string;
  tipoEmision: string;
  digitoVerificador: number;
}

export type TipoIdentificacionEcuador =
  | 'CEDULA'
  | 'RUC_NATURAL'
  | 'RUC_PRIVADA'
  | 'RUC_PUBLICO'
  | 'CONSUMIDOR_FINAL'
  | 'DESCONOCIDA';

export interface ValidacionIdentificacionResult {
  valida: boolean;
  tipo: TipoIdentificacionEcuador;
  motivo?: string;
  /**
   * Indica si el RUC cumple el algoritmo Modulo 11 legado del SRI (`RUC_PRIVADA` y `RUC_PUBLICO`).
   * El SRI emite RUCs modernos (como sociedades S.A.S., p. ej. 1793212860001) fuera del Modulo 11
   * tradicional, por lo que `valida` sera `true` siempre que su estructura sea valida.
   */
  modulo11LegadoValido?: boolean;
  /** Indica explicitamente que la validacion se realizo de forma local (formato y rangos SRI). */
  validacionLocal: true;
}

function esProvinciaEcuador(provinciaStr: string): boolean {
  const prov = Number.parseInt(provinciaStr, 10);
  return (prov >= 1 && prov <= 24) || prov === 30;
}

function todosDigitosIguales(valor: string): boolean {
  return valor.length > 0 && valor.split('').every((ch) => ch === valor[0]);
}

function esFechaCalendarioValida(ddmmyyyy: string): boolean {
  const dia = Number.parseInt(ddmmyyyy.slice(0, 2), 10);
  const mes = Number.parseInt(ddmmyyyy.slice(2, 4), 10);
  const anio = Number.parseInt(ddmmyyyy.slice(4, 8), 10);
  if (mes < 1 || mes > 12 || dia < 1 || anio < 1900) {
    return false;
  }
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));
  return (
    fecha.getUTCFullYear() === anio &&
    fecha.getUTCMonth() === mes - 1 &&
    fecha.getUTCDate() === dia
  );
}

/**
 * Calcula el digito verificador Modulo 11 segun la Ficha Tecnica de Comprobantes Electronicos del SRI.
 * Acepta exactamente 48 digitos numericos y devuelve un digito entre 0 y 9.
 */
export function calcularDigitoVerificadorModulo11(claveBase48: string): number {
  const limpia = String(claveBase48 ?? '').trim();
  if (!/^\d{48}$/.test(limpia)) {
    throw new Error('La base de clave de acceso debe contener exactamente 48 digitos numericos.');
  }

  let factor = 2;
  let suma = 0;

  for (let i = limpia.length - 1; i >= 0; i -= 1) {
    const digito = limpia.charCodeAt(i) - 48;
    suma += digito * factor;
    factor = factor === 7 ? 2 : factor + 1;
  }

  const residuo = suma % 11;
  const dv = 11 - residuo;
  if (dv === 11) {
    return 0;
  }
  if (dv === 10) {
    return 1;
  }
  return dv;
}

/**
 * Valida localmente una clave de acceso SRI de 49 digitos:
 * longitud exacta, fecha calendario valida, ambiente ('1'|'2') y digito verificador Modulo 11.
 */
export function validarClaveAcceso(clave: string): boolean {
  const limpia = String(clave ?? '').trim();
  if (!/^\d{49}$/.test(limpia)) {
    return false;
  }
  if (!esFechaCalendarioValida(limpia.slice(0, 8))) {
    return false;
  }
  const ambiente = limpia.slice(23, 24);
  if (ambiente !== '1' && ambiente !== '2') {
    return false;
  }
  const esperado = calcularDigitoVerificadorModulo11(limpia.slice(0, 48));
  const actual = Number.parseInt(limpia.slice(48, 49), 10);
  return esperado === actual;
}

/**
 * Decodifica los componentes estructurales de una clave de acceso SRI de 49 digitos.
 * Lanza Error si la cadena no tiene exactamente 49 digitos numericos o su fecha es invalida.
 */
export function parsearClaveAcceso(clave: string): ClaveAccesoParseada {
  const limpia = String(clave ?? '').trim();
  if (!/^\d{49}$/.test(limpia)) {
    throw new Error('La clave de acceso debe tener exactamente 49 digitos numericos.');
  }

  const fechaEmisionRaw = limpia.slice(0, 8);
  if (!esFechaCalendarioValida(fechaEmisionRaw)) {
    throw new Error('La fecha codificada en la clave de acceso no es una fecha calendario valida.');
  }

  const ambienteRaw = limpia.slice(23, 24);
  if (ambienteRaw !== '1' && ambienteRaw !== '2') {
    throw new Error(`Ambiente SRI invalido en clave de acceso: '${ambienteRaw}'.`);
  }

  const dia = fechaEmisionRaw.slice(0, 2);
  const mes = fechaEmisionRaw.slice(2, 4);
  const anio = fechaEmisionRaw.slice(4, 8);
  const tipoComprobante = limpia.slice(8, 10);
  const rucEmisor = limpia.slice(10, 23);
  const establecimiento = limpia.slice(24, 27);
  const puntoEmision = limpia.slice(27, 30);
  const secuencial = limpia.slice(30, 39);
  const codigoNumerico = limpia.slice(39, 47);
  const tipoEmision = limpia.slice(47, 48);
  const digitoVerificador = Number.parseInt(limpia.slice(48, 49), 10);
  const ambiente: AmbienteSri = ambienteRaw === '2' ? 2 : 1;

  return {
    claveAcceso: limpia,
    valida: validarClaveAcceso(limpia),
    fechaEmision: `${anio}-${mes}-${dia}`,
    fechaEmisionRaw,
    tipoComprobante,
    tipoComprobanteNombre: NOMBRES_COMPROBANTE[tipoComprobante] ?? 'Comprobante Electronico',
    rucEmisor,
    ambiente,
    ambienteNombre: ambiente === 2 ? 'PRODUCCION' : 'PRUEBAS',
    establecimiento,
    puntoEmision,
    serie: `${establecimiento}-${puntoEmision}`,
    secuencial,
    numeroComprobante: `${establecimiento}-${puntoEmision}-${secuencial}`,
    codigoNumerico,
    tipoEmision,
    digitoVerificador,
  };
}

function validarCedulaModulo10(cedula: string): boolean {
  const tercerDigito = Number.parseInt(cedula.slice(2, 3), 10);
  if (tercerDigito < 0 || tercerDigito > 5) {
    return false;
  }
  const coeficientes = [2, 1, 2, 1, 2, 1, 2, 1, 2];
  let suma = 0;
  for (let i = 0; i < 9; i += 1) {
    const prod = (cedula.charCodeAt(i) - 48) * (coeficientes[i] ?? 1);
    suma += prod >= 10 ? prod - 9 : prod;
  }
  const verificador = (10 - (suma % 10)) % 10;
  return verificador === cedula.charCodeAt(9) - 48;
}

function validarModulo11Clasico(digitos: string, coeficientes: number[], indiceVerificador: number): boolean {
  let suma = 0;
  for (let i = 0; i < coeficientes.length; i += 1) {
    suma += (digitos.charCodeAt(i) - 48) * (coeficientes[i] ?? 0);
  }
  const residuo = suma % 11;
  const esperado = residuo === 0 ? 0 : 11 - residuo;
  if (esperado >= 10) {
    return false;
  }
  return esperado === digitos.charCodeAt(indiceVerificador) - 48;
}

/**
 * Valida localmente identificaciones ecuatorianas:
 * - Cedula (10 digitos) y RUC persona natural (tercer digito 0-5): estructura + Modulo 10.
 * - RUC sociedad privada (tercer digito 9) y sector publico (tercer digito 6): estructura
 *   estricta (13 digitos, provincia 01-24 o 30, establecimiento distinto de 000/0000), devolviendo
 *   `valida: true` tambien para RUCs modernos como S.A.S. (p. ej. 1793212860001) e informando
 *   adicionalmente `modulo11LegadoValido` cuando cumple el algoritmo Modulo 11 clasico.
 * - Consumidor Final (`9999999999999`).
 *
 * Nota: es una validacion puramente local sin consulta al Registro Civil ni catastro del SRI.
 */
export function validarIdentificacionEcuador(identificacion: string): ValidacionIdentificacionResult {
  const limpia = String(identificacion ?? '').trim();

  if (limpia === '9999999999999') {
    return { valida: true, tipo: 'CONSUMIDOR_FINAL', validacionLocal: true };
  }

  if (!/^\d+$/.test(limpia) || (limpia.length !== 10 && limpia.length !== 13)) {
    return {
      valida: false,
      tipo: 'DESCONOCIDA',
      motivo: 'La identificacion debe tener 10 digitos (cedula) o 13 digitos (RUC).',
      validacionLocal: true,
    };
  }

  if (todosDigitosIguales(limpia)) {
    return {
      valida: false,
      tipo: limpia.length === 10 ? 'CEDULA' : 'RUC_NATURAL',
      motivo: 'La identificacion no puede tener todos los digitos iguales.',
      validacionLocal: true,
    };
  }

  if (!esProvinciaEcuador(limpia.slice(0, 2))) {
    return {
      valida: false,
      tipo: limpia.length === 10 ? 'CEDULA' : 'RUC_NATURAL',
      motivo: 'Codigo de provincia invalido (debe estar entre 01-24 o ser 30).',
      validacionLocal: true,
    };
  }

  if (limpia.length === 10) {
    const ok = validarCedulaModulo10(limpia);
    return ok
      ? { valida: true, tipo: 'CEDULA', validacionLocal: true }
      : {
          valida: false,
          tipo: 'CEDULA',
          motivo: 'Digito verificador Modulo 10 invalido para cedula ecuatoriana.',
          validacionLocal: true,
        };
  }

  const tercerDigito = limpia.slice(2, 3);
  if (tercerDigito === '9') {
    if (limpia.slice(10, 13) === '000') {
      return {
        valida: false,
        tipo: 'RUC_PRIVADA',
        motivo: 'El establecimiento final del RUC privado no puede ser 000.',
        modulo11LegadoValido: false,
        validacionLocal: true,
      };
    }
    const modulo11LegadoValido = validarModulo11Clasico(limpia, [4, 3, 2, 7, 6, 5, 4, 3, 2], 9);
    return {
      valida: true,
      tipo: 'RUC_PRIVADA',
      modulo11LegadoValido,
      validacionLocal: true,
    };
  }

  if (tercerDigito === '6') {
    if (limpia.slice(9, 13) === '0000' || limpia.slice(10, 13) === '000') {
      return {
        valida: false,
        tipo: 'RUC_PUBLICO',
        motivo: 'El establecimiento final del RUC publico no puede ser 0000 ni terminar en 000.',
        modulo11LegadoValido: false,
        validacionLocal: true,
      };
    }
    const modulo11LegadoValido = validarModulo11Clasico(limpia, [3, 2, 7, 6, 5, 4, 3, 2], 8);
    return {
      valida: true,
      tipo: 'RUC_PUBLICO',
      modulo11LegadoValido,
      validacionLocal: true,
    };
  }

  const tercerNum = Number.parseInt(tercerDigito, 10);
  if (tercerNum >= 0 && tercerNum <= 5) {
    if (limpia.slice(10, 13) === '000') {
      return {
        valida: false,
        tipo: 'RUC_NATURAL',
        motivo: 'El establecimiento final del RUC natural no puede ser 000.',
        validacionLocal: true,
      };
    }
    const ok = validarCedulaModulo10(limpia.slice(0, 10));
    return ok
      ? { valida: true, tipo: 'RUC_NATURAL', validacionLocal: true }
      : {
          valida: false,
          tipo: 'RUC_NATURAL',
          motivo: 'Digito verificador Modulo 10 invalido en los primeros 10 digitos del RUC natural.',
          validacionLocal: true,
        };
  }

  return {
    valida: false,
    tipo: 'DESCONOCIDA',
    motivo: `Tercer digito '${tercerDigito}' no reconocido para formato local clasico.`,
    validacionLocal: true,
  };
}

/**
 * Redondeo estricto HALF_UP sin errores de punto flotante IEEE-754,
 * consistente con `Decimal.quantize(..., ROUND_HALF_UP)` del backend de EMITE y normativa SRI.
 */
export function redondearSri(valor: number, decimales: 2 | 6 = 2): number {
  if (!Number.isFinite(valor)) {
    throw new Error('El valor a redondear debe ser un numero finito.');
  }
  const factor = Math.pow(10, decimales);
  const texto = valor.toString();
  const negativo = valor < 0;
  const absTexto = negativo ? texto.slice(1) : texto;

  // Normalizar notacion cientifica si aplica
  const matchExp = /^(\d+)(?:\.(\d+))?[eE]([+-]?\d+)$/.exec(absTexto);
  let entera = '';
  let fraccion = '';

  if (matchExp) {
    const intPart = matchExp[1] ?? '0';
    const fracPart = matchExp[2] ?? '';
    const exp = Number.parseInt(matchExp[3] ?? '0', 10);
    const digitos = intPart + fracPart;
    const puntoOriginal = intPart.length;
    const puntoNuevo = puntoOriginal + exp;
    if (puntoNuevo <= 0) {
      entera = '0';
      fraccion = '0'.repeat(-puntoNuevo) + digitos;
    } else if (puntoNuevo >= digitos.length) {
      entera = digitos + '0'.repeat(puntoNuevo - digitos.length);
      fraccion = '';
    } else {
      entera = digitos.slice(0, puntoNuevo);
      fraccion = digitos.slice(puntoNuevo);
    }
  } else {
    const partes = absTexto.split('.');
    entera = partes[0] || '0';
    fraccion = partes[1] || '';
  }

  const fraccionPad = fraccion.padEnd(decimales + 1, '0');
  const baseEscalado = BigInt((entera + fraccionPad.slice(0, decimales)).replace(/^0+(?=\d)/, '') || '0');
  const siguienteDigito = Number.parseInt(fraccionPad[decimales] ?? '0', 10);
  const redondeado = siguienteDigito >= 5 ? baseEscalado + 1n : baseEscalado;
  const resultadoAbs = Number(redondeado) / factor;

  if (resultadoAbs === 0) {
    return 0;
  }
  return negativo ? -resultadoAbs : resultadoAbs;
}
