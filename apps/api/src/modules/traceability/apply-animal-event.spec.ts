import { applyAnimalEvent, reduceAnimal, initialAnimalState, MinimalEvent } from './apply-animal-event';

const ev = (eventType: string, eventDate: string, data: any = {}): MinimalEvent => ({ eventType, eventDate, data });

describe('apply-animal-event · reductor del agregado', () => {
  it('BIRTH inicializa el agregado', () => {
    const s = reduceAnimal([ev('BIRTH', '2024-01-01', { sex: 'FEMALE', breed: 'Gyr', weightKg: 35 })]);
    expect(s.exists).toBe(true);
    expect(s.bornOnFarm).toBe(true);
    expect(s.sex).toBe('FEMALE');
    expect(s.currentWeightKg).toBe(35);
    expect(s.lifecycle).toBe('ALIVE');
  });

  it('ACQUISITION da de alta un animal comprado', () => {
    const s = reduceAnimal([ev('ACQUISITION', '2024-02-01', { from: 'Subasta', weightKg: 280, toFarmId: 'f1' })]);
    expect(s.exists).toBe(true);
    expect(s.bornOnFarm).toBe(false);
    expect(s.currentFarmId).toBe('f1');
  });

  it('WEIGHT actualiza peso, GMD y cuenta pesajes', () => {
    const s = reduceAnimal([
      ev('BIRTH', '2024-01-01', { sex: 'MALE' }),
      ev('WEIGHT', '2024-03-01', { weightKg: 120, gmdKgDay: 0.8 }),
      ev('WEIGHT', '2024-05-01', { weightKg: 180, gmdKgDay: 1.0 }),
    ]);
    expect(s.currentWeightKg).toBe(180);
    expect(s.gmdKgDay).toBe(1.0);
    expect(s.weighingsCount).toBe(2);
  });

  it('VACCINATION acumula retiro de carne tomando el más lejano', () => {
    const s = reduceAnimal([
      ev('BIRTH', '2024-01-01', { sex: 'MALE' }),
      ev('VACCINATION', '2024-06-01', { vaccine: 'Aftosa', meatWithholdDays: 21 }),
    ]);
    expect(s.vaccinationsCount).toBe(1);
    expect(s.meatWithholdUntil).toBe(new Date('2024-06-22T00:00:00.000Z').toISOString());
  });

  it('ciclo reproductivo: servicio → preñez → parto → secado', () => {
    const s = reduceAnimal([
      ev('BIRTH', '2022-01-01', { sex: 'FEMALE' }),
      ev('INSEMINATION', '2024-01-10', { sireId: 't1' }),
      ev('PREGNANCY_DIAGNOSIS', '2024-02-20', { result: 'POSITIVO' }),
      ev('CALVING_LACTATION', '2024-10-15', { lactationNumber: 1 }),
      ev('DRYING', '2025-07-01', {}),
    ]);
    expect(s.lastServiceType).toBe('INSEMINATION');
    expect(s.lactationNumber).toBe(1);
    expect(s.reproStatus).toBe('HORRA_SECA');
  });

  it('BIRTH de la cría cuenta como parto de la madre (agregado ya existe)', () => {
    const s = reduceAnimal([
      ev('BIRTH', '2022-01-01', { sex: 'FEMALE' }), // nacimiento de la vaca
      ev('BIRTH', '2024-10-15', { sex: 'MALE' }), // parto: nace su ternero
    ]);
    expect(s.calvings).toBe(1);
  });

  it('DISEASE registra diagnósticos activos sin duplicar', () => {
    const s = reduceAnimal([
      ev('BIRTH', '2024-01-01', {}),
      ev('DISEASE', '2024-03-01', { diagnosis: 'Mastitis' }),
      ev('DISEASE', '2024-03-05', { diagnosis: 'Mastitis' }),
    ]);
    expect(s.activeDiseases).toEqual(['Mastitis']);
  });

  it('TRANSFER y BATCH_CHANGE actualizan ubicación', () => {
    const s = reduceAnimal([
      ev('BIRTH', '2024-01-01', {}),
      ev('TRANSFER', '2024-04-01', { toFarmId: 'f2', toPaddockId: 'p9' }),
      ev('BATCH_CHANGE', '2024-04-02', { toBatchId: 'b3' }),
    ]);
    expect(s.currentFarmId).toBe('f2');
    expect(s.currentPaddockId).toBe('p9');
    expect(s.currentBatchId).toBe('b3');
  });

  it('SALE y DEATH cierran el ciclo de vida', () => {
    const sold = reduceAnimal([ev('BIRTH', '2024-01-01', {}), ev('SALE', '2025-01-01', { priceCop: 2000000 })]);
    expect(sold.lifecycle).toBe('SOLD');
    expect(sold.exitDate).toBe(new Date('2025-01-01').toISOString());

    const dead = reduceAnimal([ev('BIRTH', '2024-01-01', {}), ev('DEATH', '2025-02-01', { cause: 'Timpanismo' })]);
    expect(dead.lifecycle).toBe('DEAD');
    expect(dead.exitReason).toBe('DEATH');
  });

  it('es determinista: replay produce el mismo estado', () => {
    const events = [
      ev('BIRTH', '2024-01-01', { sex: 'FEMALE' }),
      ev('WEIGHT', '2024-03-01', { weightKg: 100 }),
      ev('INSEMINATION', '2024-04-01', {}),
    ];
    expect(reduceAnimal(events)).toEqual(reduceAnimal(events));
  });

  it('reconstrucción incremental coincide con reducción completa (snapshot + tail)', () => {
    const events = [
      ev('BIRTH', '2024-01-01', { sex: 'FEMALE' }),
      ev('WEIGHT', '2024-03-01', { weightKg: 100 }),
      ev('WEIGHT', '2024-05-01', { weightKg: 150 }),
      ev('INSEMINATION', '2024-06-01', {}),
    ];
    const full = reduceAnimal(events);
    const snapshot = reduceAnimal(events.slice(0, 2)); // estado en sequence=2
    const incremental = events.slice(2).reduce(applyAnimalEvent, snapshot);
    expect(incremental).toEqual(full);
  });
});
