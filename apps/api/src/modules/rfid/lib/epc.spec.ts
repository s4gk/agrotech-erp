import { normalizeEpc, isValidEpc, digitsOnly } from './epc';

describe('epc · normalización ISO 11784/85', () => {
  it('normaliza un EPC de 15 dígitos limpio', () => {
    const r = normalizeEpc('840003456789123');
    expect(r.valid).toBe(true);
    expect(r.epc).toBe('840003456789123');
    expect(r.countryCode).toBe('840');
    expect(r.nationalId).toBe('003456789123');
  });

  it('tolera espacios, puntos y guiones', () => {
    expect(normalizeEpc('982 000-123.456789').epc).toBe('982000123456789');
    expect(normalizeEpc('982 000-123.456789').valid).toBe(true);
  });

  it('toma los últimos 15 dígitos si vienen prefijos extra', () => {
    const r = normalizeEpc('00000840003456789123');
    expect(r.epc).toBe('840003456789123');
    expect(r.valid).toBe(true);
  });

  it('marca inválido si faltan dígitos (no es EPC ISO completo)', () => {
    const r = normalizeEpc('12345');
    expect(r.valid).toBe(false);
    expect(r.reason).toContain('longitud');
  });

  it('marca inválido país fuera de rango', () => {
    const r = normalizeEpc('001003456789123'); // país 001 reservado
    expect(r.valid).toBe(false);
    expect(r.reason).toContain('país');
  });

  it('rechaza vacío', () => {
    expect(normalizeEpc('').valid).toBe(false);
    expect(isValidEpc('')).toBe(false);
  });

  it('digitsOnly extrae solo números', () => {
    expect(digitsOnly('abc840xyz123')).toBe('840123');
  });

  it('isValidEpc es consistente con normalizeEpc', () => {
    expect(isValidEpc('840003456789123')).toBe(true);
    expect(isValidEpc('hola')).toBe(false);
  });
});
