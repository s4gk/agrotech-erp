// Tests de la validación de documento tributario por país (vive en @agrotech/shared,
// se prueba aquí porque el API es el único paquete con runner de jest configurado).
import { validateTaxId, getTaxIdHint } from '@agrotech/shared';

describe('validateTaxId', () => {
  it('acepta vacío (campo opcional)', () => {
    expect(validateTaxId('CO', '').valid).toBe(true);
    expect(validateTaxId('MX', '   ').valid).toBe(true);
  });

  it('Colombia (NIT): 9-11 dígitos, tolera puntos y guion', () => {
    expect(validateTaxId('CO', '900.123.456-7').valid).toBe(true);
    expect(validateTaxId('CO', '900123456').valid).toBe(true);
    expect(validateTaxId('CO', '123').valid).toBe(false);
  });

  it('Ecuador (RUC): 13 dígitos', () => {
    expect(validateTaxId('EC', '1790012345001').valid).toBe(true);
    expect(validateTaxId('EC', '17900123').valid).toBe(false);
  });

  it('Perú (RUC): 11 dígitos iniciando en 10/15/16/17/20', () => {
    expect(validateTaxId('PE', '20123456789').valid).toBe(true);
    expect(validateTaxId('PE', '30123456789').valid).toBe(false); // prefijo inválido
    expect(validateTaxId('PE', '2012345678').valid).toBe(false); // 10 dígitos
  });

  it('México (RFC): 12-13 caracteres alfanuméricos, case-insensitive', () => {
    expect(validateTaxId('MX', 'XAXX010101000').valid).toBe(true); // persona moral genérica
    expect(validateTaxId('MX', 'mabc800101xyz').valid).toBe(true); // minúsculas
    expect(validateTaxId('MX', '12345').valid).toBe(false);
  });

  it('país desconocido usa el perfil por defecto (CO)', () => {
    expect(validateTaxId(null, '900123456').valid).toBe(true);
  });

  it('mensaje de error trae la pista del formato', () => {
    const r = validateTaxId('EC', 'abc');
    expect(r.valid).toBe(false);
    expect(r.message).toBe(getTaxIdHint('EC'));
  });
});
