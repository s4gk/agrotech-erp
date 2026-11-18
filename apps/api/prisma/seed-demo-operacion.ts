/**
 * Seed de demostración de la operación ganadera (complemento de seed-demo-cartera.ts).
 *
 * Puebla la organización demo con: segunda finca, potreros con polígono (mapa)
 * y rotación, hato (vacas, novillas, toros, terneros, novillos) con historial
 * de eventos, ordeños de los últimos 14 días, tanque, personal, tareas, socios,
 * guías de movimiento, peritajes y notificaciones.
 *
 * Requiere haber corrido antes seed-demo-cartera.ts (crea la organización).
 *
 * NO es re-ejecutable: los eventos del animal son inmutables (trigger en BD) y
 * por eso los animales demo no se pueden borrar. Si ya hay animales en la
 * organización demo, el script se detiene sin tocar nada.
 *
 *   pnpm --filter @agrotech/api exec ts-node prisma/seed-demo-operacion.ts
 */
import {
  PrismaClient,
  Prisma,
  AnimalSex,
  AnimalEventType,
  FemaleAnimalStatus,
  MaleAnimalStatus,
  PaddockStatus,
  FarmType,
  MilkingShift,
  MilkingMethod,
  MilkingSessionStatus,
  LactationStatus,
  TaskPriority,
  TaskStatus,
  MovementGuideStatus,
  PeritajeStatus,
  NotificationType,
  NotificationSeverity,
  BatchType,
} from '@prisma/client';

const prisma = new PrismaClient();
const DEMO_TAX_ID = 'DEMO-900123456';

const dec = (n: number, p = 2) => new Prisma.Decimal(n.toFixed(p));
function daysAgo(n: number): Date {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() - n);
  return d;
}
function atHour(d: Date, h: number): Date {
  const x = new Date(d);
  x.setUTCHours(h, 0, 0, 0);
  return x;
}
/** PRNG determinista para que dos corridas generen los mismos números. */
let seed = 20261108;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const between = (a: number, b: number) => a + rnd() * (b - a);

/** Rectángulo GeoJSON de `ha` hectáreas aprox. a partir de una esquina. */
function polygon(lat: number, lng: number, ha: number) {
  const sideM = Math.sqrt(ha * 10_000);
  const dLat = sideM / 111_320;
  const dLng = sideM / (111_320 * Math.cos((lat * Math.PI) / 180));
  const ring = [
    [lng, lat],
    [lng + dLng * 1.3, lat],
    [lng + dLng * 1.3, lat + dLat / 1.3],
    [lng, lat + dLat / 1.3],
    [lng, lat],
  ];
  return {
    geometry: { type: 'Polygon', coordinates: [ring] },
    centroidLat: lat + dLat / 2.6,
    centroidLng: lng + dLng * 0.65,
  };
}

async function main() {
  console.log('▶ Sembrando operación ganadera demo…');
  const org = await prisma.organization.findFirst({ where: { taxId: DEMO_TAX_ID } });
  if (!org) throw new Error('No existe la organización demo. Corre primero seed-demo-cartera.ts');
  const farm1 = await prisma.farm.findFirst({ where: { organizationId: org.id }, orderBy: { createdAt: 'asc' } });
  if (!farm1) throw new Error('La organización demo no tiene finca');

  if ((await prisma.animal.count({ where: { organizationId: org.id } })) > 0) {
    console.log('✔ La organización demo ya tiene animales; no se toca nada.');
    return;
  }
  const orgId = org.id;

  // La finca 1 tiene coordenadas para que el mapa tenga dónde centrarse.
  const BASE_LAT = 8.7480;
  const BASE_LNG = -75.8810;
  await prisma.farm.update({
    where: { id: farm1.id },
    data: { latitude: dec(BASE_LAT, 7), longitude: dec(BASE_LNG, 7), farmType: FarmType.DUAL_PURPOSE },
  });
  const farm2 = await prisma.farm.create({
    data: {
      organizationId: orgId,
      name: 'El Retiro',
      municipality: 'Sahagún',
      department: 'Córdoba',
      hectares: dec(85),
      latitude: dec(8.9470, 7),
      longitude: dec(-75.4430, 7),
      farmType: FarmType.BEEF,
    },
  });

  // ─── Personal ──────────────────────────────────────────────────────────────
  const workerDefs = [
    { fullName: 'Carlos Mario Pérez', role: 'Mayordomo', salary: 2_400_000, farm: farm1.id, doc: '10934521' },
    { fullName: 'Luz Marina Hoyos', role: 'Ordeñadora', salary: 1_750_000, farm: farm1.id, doc: '25881904' },
    { fullName: 'José Alfredo Díaz', role: 'Ordeñador', salary: 1_750_000, farm: farm1.id, doc: '78301122' },
    { fullName: 'Dario Fuentes', role: 'Vaquero', salary: 1_650_000, farm: farm1.id, doc: '1067845210' },
    { fullName: 'Andrés Camargo', role: 'Veterinario', salary: 3_800_000, farm: farm1.id, doc: '1070223344' },
    { fullName: 'Wilson Ortega', role: 'Capataz', salary: 2_100_000, farm: farm2.id, doc: '92110034' },
    { fullName: 'Yeison Torres', role: 'Vaquero', salary: 1_650_000, farm: farm2.id, doc: '1003456721' },
  ];
  const workers = [];
  for (const w of workerDefs) {
    workers.push(
      await prisma.worker.create({
        data: {
          organizationId: orgId,
          farmId: w.farm,
          fullName: w.fullName,
          documentNumber: w.doc,
          role: w.role,
          phone: `300${Math.floor(1_000_000 + rnd() * 8_999_999)}`,
          baseSalary: dec(w.salary),
          hireDate: daysAgo(Math.floor(between(200, 1800))),
        },
      }),
    );
  }
  const [mayordomo, ordeñadora, ordeñador, vaquero, vet, capataz] = workers;

  for (let d = 0; d < 14; d++) {
    const date = daysAgo(d);
    if (date.getUTCDay() === 0) continue;
    for (const w of workers.slice(0, 5)) {
      const ot = d % 4 === 0 && w !== vet;
      await prisma.workLog.create({
        data: { organizationId: orgId, workerId: w.id, workDate: date, hours: dec(8), kind: 'REGULAR' },
      });
      if (ot) {
        await prisma.workLog.create({
          data: { organizationId: orgId, workerId: w.id, workDate: date, hours: dec(2), kind: 'OVERTIME', notes: 'Embarque de ganado' },
        });
      }
    }
  }

  // ─── Potreros ──────────────────────────────────────────────────────────────
  const paddockDefs: Array<{ name: string; ha: number; forage: string; status: PaddockStatus; farm: string; dLat: number; dLng: number }> = [
    { name: 'Potrero 1 · La Ceiba', ha: 12, forage: 'Brachiaria brizantha', status: PaddockStatus.OCCUPIED, farm: farm1.id, dLat: 0, dLng: 0 },
    { name: 'Potrero 2 · El Mango', ha: 9, forage: 'Panicum maximum Mombasa', status: PaddockStatus.OCCUPIED, farm: farm1.id, dLat: 0, dLng: 0.0045 },
    { name: 'Potrero 3 · Los Almendros', ha: 15, forage: 'Brachiaria decumbens', status: PaddockStatus.RESTING, farm: farm1.id, dLat: 0.0035, dLng: 0 },
    { name: 'Potrero 4 · La Palma', ha: 8, forage: 'Pasto Toledo', status: PaddockStatus.AVAILABLE, farm: farm1.id, dLat: 0.0035, dLng: 0.0045 },
    { name: 'Potrero 5 · El Zapal', ha: 20, forage: 'Angleton', status: PaddockStatus.OCCUPIED, farm: farm1.id, dLat: 0.0075, dLng: 0 },
    { name: 'Potrero 6 · Ciénaga', ha: 6, forage: 'Pasto de corte King Grass', status: PaddockStatus.CLOSED, farm: farm1.id, dLat: 0.0075, dLng: 0.0055 },
    { name: 'Lote Norte', ha: 18, forage: 'Brachiaria humidicola', status: PaddockStatus.OCCUPIED, farm: farm2.id, dLat: 0, dLng: 0 },
    { name: 'Lote Sur', ha: 14, forage: 'Brachiaria decumbens', status: PaddockStatus.RESTING, farm: farm2.id, dLat: 0.004, dLng: 0 },
  ];
  const paddocks = [];
  for (const p of paddockDefs) {
    const baseLat = (p.farm === farm1.id ? BASE_LAT : 8.9470) + p.dLat;
    const baseLng = (p.farm === farm1.id ? BASE_LNG : -75.4430) + p.dLng;
    const poly = polygon(baseLat, baseLng, p.ha);
    paddocks.push(
      await prisma.paddock.create({
        data: {
          organizationId: orgId,
          farmId: p.farm,
          name: p.name,
          hectares: dec(p.ha),
          areaHa: dec(p.ha, 4),
          mainForage: p.forage,
          status: p.status,
          geometry: poly.geometry,
          centroidLat: dec(poly.centroidLat, 7),
          centroidLng: dec(poly.centroidLng, 7),
        },
      }),
    );
  }
  // Rotación: ocupaciones cerradas del pasado + las vigentes de los potreros ocupados.
  const occupations = [
    { p: 0, start: 40, planned: 5, end: 35, head: 22, label: 'Lote lechero' },
    { p: 0, start: 8, planned: 6, end: null, head: 22, label: 'Lote lechero' },
    { p: 1, start: 30, planned: 4, end: 26, head: 14, label: 'Novillas' },
    { p: 1, start: 3, planned: 5, end: null, head: 14, label: 'Novillas' },
    { p: 2, start: 25, planned: 5, end: 19, head: 22, label: 'Lote lechero' },
    { p: 4, start: 12, planned: 10, end: null, head: 9, label: 'Ceba' },
    { p: 6, start: 20, planned: 15, end: null, head: 8, label: 'Ceba El Retiro' },
    { p: 7, start: 45, planned: 12, end: 31, head: 8, label: 'Ceba El Retiro' },
  ];
  for (const o of occupations) {
    await prisma.paddockOccupation.create({
      data: {
        organizationId: orgId,
        paddockId: paddocks[o.p].id,
        startDate: daysAgo(o.start),
        plannedDays: o.planned,
        actualEndDate: o.end === null ? null : daysAgo(o.end),
        headCount: o.head,
        batchLabel: o.label,
      },
    });
  }

  // ─── Hato ──────────────────────────────────────────────────────────────────
  const breeds = ['Holstein x Cebú', 'Gyr Lechero', 'Girolando', 'Brahman', 'Romosinuano'];
  const cowNames = ['Estrella', 'Paloma', 'Canela', 'Luna', 'Mariposa', 'Niña', 'Clavelina', 'Pintada', 'Morena', 'Reina', 'Gaviota', 'Amapola', 'Sultana', 'Bonita', 'Cereza', 'Dalia', 'Fiorella', 'Gitana', 'Hortensia', 'Isabela', 'Jazmín', 'Kenia'];
  let tagSeq = 4100;
  const nextTag = () => `CO-${++tagSeq}`;

  async function newAnimal(farmId: string, a: {
    sex: AnimalSex; ageMonths: number; weight: number; female?: FemaleAnimalStatus; male?: MaleAnimalStatus;
    name?: string; breed?: string; dam?: string; sire?: string; gmd?: number;
  }) {
    const birth = new Date();
    birth.setUTCMonth(birth.getUTCMonth() - a.ageMonths);
    birth.setUTCDate(Math.max(1, Math.min(28, birth.getUTCDate())));
    const tag = nextTag();
    return prisma.animal.create({
      data: {
        organizationId: orgId,
        farmId,
        officialTag: tag,
        privateTag: String(tagSeq - 4000).padStart(3, '0'),
        name: a.name,
        breed: a.breed ?? breeds[Math.floor(rnd() * breeds.length)],
        sex: a.sex,
        birthDate: birth,
        color: ['Pinto', 'Colorado', 'Negro', 'Blanco', 'Barroso'][Math.floor(rnd() * 5)],
        currentWeightKg: dec(a.weight),
        dailyWeightGainKg: a.gmd ? dec(a.gmd, 4) : null,
        femaleStatus: a.female ?? null,
        maleStatus: a.male ?? null,
        damId: a.dam,
        sireId: a.sire,
      },
    });
  }

  // Toros primero (los demás los referencian como padre).
  const bull1 = await newAnimal(farm1.id, { sex: 'MALE', ageMonths: 60, weight: 820, male: MaleAnimalStatus.TORO_REPRODUCTOR, name: 'Trueno', breed: 'Gyr Lechero' });
  const bull2 = await newAnimal(farm1.id, { sex: 'MALE', ageMonths: 48, weight: 780, male: MaleAnimalStatus.TORO_REPRODUCTOR, name: 'Capitán', breed: 'Holstein x Cebú' });

  // Vacas: 16 lactantes, 3 secas, 3 gestantes avanzadas, 1 descarte.
  const cows: Array<{ animal: Awaited<ReturnType<typeof newAnimal>>; kind: 'LAC' | 'DRY' | 'PREG' | 'DISC'; lacNo: number; dim: number; peak: number }> = [];
  for (let i = 0; i < 22; i++) {
    const kind: 'LAC' | 'DRY' | 'PREG' | 'DISC' = i < 16 ? 'LAC' : i < 19 ? 'DRY' : i < 21 ? 'PREG' : 'DISC';
    const status =
      kind === 'LAC' ? FemaleAnimalStatus.LACTANTE
        : kind === 'DRY' ? FemaleAnimalStatus.HORRA_SECA
        : kind === 'PREG' ? FemaleAnimalStatus.GESTANTE_AVANZADA
        : FemaleAnimalStatus.DESCARTE;
    const animal = await newAnimal(farm1.id, {
      sex: 'FEMALE', ageMonths: Math.floor(between(36, 96)), weight: between(430, 560),
      female: status, name: cowNames[i], sire: i % 2 ? bull1.id : bull2.id,
    });
    cows.push({
      animal, kind,
      lacNo: 1 + Math.floor(rnd() * 4),
      dim: kind === 'LAC' ? Math.floor(between(25, 260)) : 0,
      peak: between(14, 24),
    });
  }
  const lactating = cows.filter((c) => c.kind === 'LAC');

  const heifers = [];
  for (let i = 0; i < 8; i++) {
    heifers.push(await newAnimal(farm1.id, { sex: 'FEMALE', ageMonths: Math.floor(between(14, 26)), weight: between(280, 380), female: i < 5 ? FemaleAnimalStatus.NOVILLA_LEVANTE : FemaleAnimalStatus.NOVILLA_VIENTRE, gmd: between(0.45, 0.75) }));
  }
  const calves = [];
  for (let i = 0; i < 6; i++) {
    const dam = lactating[i];
    calves.push(await newAnimal(farm1.id, {
      sex: i % 2 ? 'FEMALE' : 'MALE', ageMonths: Math.floor(between(1, 7)), weight: between(55, 150),
      female: i % 2 ? FemaleAnimalStatus.TERNERA : undefined, male: i % 2 ? undefined : MaleAnimalStatus.TERNERO,
      dam: dam.animal.id, sire: bull1.id, gmd: between(0.55, 0.85),
    }));
  }
  const steers = [];
  for (let i = 0; i < 9; i++) {
    steers.push(await newAnimal(farm1.id, { sex: 'MALE', ageMonths: Math.floor(between(20, 32)), weight: between(380, 480), male: MaleAnimalStatus.NOVILLO_CEBA, gmd: between(0.65, 0.95) }));
  }
  const retiro = [];
  for (let i = 0; i < 8; i++) {
    retiro.push(await newAnimal(farm2.id, { sex: 'MALE', ageMonths: Math.floor(between(18, 30)), weight: between(340, 450), male: i < 6 ? MaleAnimalStatus.NOVILLO_CEBA : MaleAnimalStatus.MAUTE, breed: 'Brahman', gmd: between(0.6, 0.9) }));
  }

  // ─── Eventos del animal (append-only: el trigger asigna secuencia y hash) ──
  const ev = (animalId: string, eventType: AnimalEventType, ago: number, data: Prisma.InputJsonValue, notes?: string) =>
    prisma.animalEvent.create({
      data: { organizationId: orgId, animalId, eventType, eventDate: atHour(daysAgo(ago), 14), data, notes },
    });

  const everyone = [...cows.map((c) => c.animal), ...heifers, ...calves, ...steers, bull1, bull2];
  // Pesajes: 3 por animal, con ganancia coherente con su GMD.
  for (const a of [...everyone, ...retiro]) {
    const w = Number(a.currentWeightKg);
    const gmd = Number(a.dailyWeightGainKg ?? 0.2);
    for (const ago of [90, 45, 5]) {
      await ev(a.id, AnimalEventType.WEIGHT, ago, { weightKg: Math.round(w - gmd * (ago - 5) * (0.9 + rnd() * 0.2)), gmdKgDay: gmd });
    }
  }
  // Vacunación aftosa a todo el hato (dos ciclos), brucelosis a las terneras/novillas.
  for (const a of [...everyone, ...retiro]) {
    await ev(a.id, AnimalEventType.VACCINATION, 170, { vaccine: 'Aftosa', lotNumber: 'AF-2605', doseMl: 2, route: 'IM', milkWithholdDays: 0, meatWithholdDays: 0, veterinarian: vet.fullName });
    if (a.farmId === farm1.id) await ev(a.id, AnimalEventType.VACCINATION, 20, { vaccine: 'Aftosa', lotNumber: 'AF-2610', doseMl: 2, route: 'IM', milkWithholdDays: 0, meatWithholdDays: 0, veterinarian: vet.fullName });
  }
  for (const h of heifers.slice(0, 5)) {
    await ev(h.id, AnimalEventType.VACCINATION, 60, { vaccine: 'Brucelosis cepa RB51', lotNumber: 'BR-118', doseMl: 2, route: 'SC', milkWithholdDays: 0, meatWithholdDays: 21, veterinarian: vet.fullName });
  }
  // Tratamientos con retiro activo (alimentan alertas de leche/carne y bloqueo de venta).
  const treated = [lactating[2], lactating[5], lactating[9]];
  for (const [i, c] of treated.entries()) {
    const ago = 2 + i * 3;
    const milkDays = 6;
    await ev(c.animal.id, AnimalEventType.DISEASE, ago + 1, { diagnosis: 'Mastitis clínica', quarter: 'PI' });
    await ev(c.animal.id, AnimalEventType.TREATMENT, ago, { product: 'Cefalexina intramamaria', dose: '1 jeringa/12h', durationDays: 4, milkWithholdDays: milkDays, meatWithholdDays: 10, veterinarian: vet.fullName });
    await prisma.animal.update({
      where: { id: c.animal.id },
      data: { milkWithholdUntil: daysAgo(ago - milkDays), meatWithholdUntil: daysAgo(ago - 10) },
    });
  }
  // Reproducción: partos, servicios, diagnósticos.
  for (const c of cows) {
    if (c.kind === 'LAC') {
      await ev(c.animal.id, AnimalEventType.BIRTH, c.dim, { sex: 'FEMALE', weightKg: 36, sireId: bull1.id, damId: c.animal.id }, 'Parto sin novedad');
      await ev(c.animal.id, AnimalEventType.CALVING_LACTATION, c.dim, { lactationNumber: c.lacNo });
      if (c.dim > 70) {
        await ev(c.animal.id, AnimalEventType.HEAT, c.dim - 60, { signs: ['monta', 'moco'] });
        await ev(c.animal.id, AnimalEventType.INSEMINATION, c.dim - 61, { semen: 'Gyr Lechero – Aranha', technician: vet.fullName });
        if (c.dim > 110) await ev(c.animal.id, AnimalEventType.PREGNANCY_DIAGNOSIS, c.dim - 100, { result: 'POSITIVO', method: 'ECO', gestationDays: 40 });
      }
    } else if (c.kind === 'PREG' || c.kind === 'DRY') {
      await ev(c.animal.id, AnimalEventType.INSEMINATION, c.kind === 'PREG' ? 240 : 210, { semen: 'Holstein – Select Sires', technician: vet.fullName });
      await ev(c.animal.id, AnimalEventType.PREGNANCY_DIAGNOSIS, c.kind === 'PREG' ? 200 : 170, { result: 'POSITIVO', method: 'ECO', gestationDays: 42 });
      if (c.kind === 'DRY') await ev(c.animal.id, AnimalEventType.DRYING, 40, { reason: 'Secado programado' });
    }
  }
  await ev(steers[0].id, AnimalEventType.ACQUISITION, 120, { origin: 'Feria ganadera de Montería', priceCop: 2_900_000, weightKg: 310, toFarmId: farm1.id });
  await ev(calves[0].id, AnimalEventType.NOTE, 4, { text: 'Ombligo infectado, se curó con yodo' });

  // ─── Ordeños de los últimos 14 días ────────────────────────────────────────
  const lacRows = new Map<string, string>();
  for (const c of lactating) {
    const lac = await prisma.lactation.create({
      data: {
        organizationId: orgId,
        animalId: c.animal.id,
        lactationNumber: c.lacNo,
        calvingDate: daysAgo(c.dim),
        status: LactationStatus.LACTATING,
        peakLiters: dec(c.peak),
        peakDim: 55,
        daysInMilk: c.dim,
        totalLiters: dec(c.peak * c.dim * 0.8),
        persistencyPct: dec(between(82, 94)),
        proj305Liters: dec(c.peak * 305 * 0.72),
      },
    });
    lacRows.set(c.animal.id, lac.id);
  }
  const tank = await prisma.milkTank.create({
    data: { organizationId: orgId, farmId: farm1.id, name: 'Tanque principal', capacityLiters: dec(1500) },
  });
  const withheldIds = new Set(treated.map((t) => t.animal.id));
  for (let d = 13; d >= 0; d--) {
    const date = daysAgo(d);
    let dayTotal = 0;
    for (const shift of [MilkingShift.AM, MilkingShift.PM]) {
      const milker = shift === 'AM' ? ordeñadora : ordeñador;
      const session = await prisma.milkingSession.create({
        data: {
          organizationId: orgId,
          farmId: farm1.id,
          sessionDate: date,
          shift,
          startedAt: atHour(date, shift === 'AM' ? 5 : 15),
          endedAt: atHour(date, shift === 'AM' ? 7 : 17),
          milkerId: milker.id,
          method: MilkingMethod.MACHINE,
          status: d === 0 && shift === 'PM' ? MilkingSessionStatus.OPEN : MilkingSessionStatus.CLOSED,
        },
      });
      let total = 0;
      let count = 0;
      for (const c of lactating) {
        const dim = c.dim - d;
        if (dim < 1) continue;
        // Curva de lactancia tipo Wood simplificada + ruido + caída por mastitis.
        const wood = c.peak * Math.pow(dim / 55, 0.2) * Math.exp(-0.0042 * (dim - 55));
        const sick = withheldIds.has(c.animal.id) && d < 8;
        const liters = Math.max(2, (wood / 2) * (shift === 'AM' ? 1.08 : 0.92) * (sick ? 0.65 : 1) * (0.93 + rnd() * 0.14));
        await prisma.milkYieldRecord.create({
          data: {
            organizationId: orgId,
            sessionId: session.id,
            animalId: c.animal.id,
            lactationId: lacRows.get(c.animal.id),
            milkerId: milker.id,
            liters: dec(liters),
            dim,
            flagged: sick,
            discardReason: sick ? 'MASTITIS' : null,
          },
        });
        if (!sick) total += liters;
        count++;
      }
      await prisma.milkingSession.update({ where: { id: session.id }, data: { cowsMilked: count, totalLiters: dec(total) } });
      dayTotal += total;
      if (!(d === 0 && shift === 'PM')) {
        await prisma.bulkTankReading.create({
          data: {
            organizationId: orgId,
            farmId: farm1.id,
            tankId: tank.id,
            readingAt: atHour(date, shift === 'AM' ? 8 : 18),
            shift,
            volumeLiters: dec(total),
            temperatureC: dec(d === 3 && shift === 'PM' ? 7.8 : between(3.2, 4.4), 1),
            fatPct: dec(between(3.4, 4.1)),
            proteinPct: dec(between(3.0, 3.4)),
            sccThousands: Math.floor(d === 6 ? 520 : between(180, 340)),
            cbtThousands: Math.floor(between(15, 70)),
            source: 'MANUAL',
          },
        });
      }
    }
  }

  // ─── Lotes ─────────────────────────────────────────────────────────────────
  await prisma.animalBatch.create({
    data: {
      organizationId: orgId, farmId: farm1.id, code: 'CEBA-01', name: 'Ceba 2026-II',
      batchType: BatchType.FATTENING, paddockId: paddocks[4].id,
      targetWeightKg: dec(500), targetDate: daysAgo(-70),
      headCount: steers.length,
      avgWeightKg: dec(steers.reduce((a, s) => a + Number(s.currentWeightKg), 0) / steers.length),
    },
  });

  // ─── Tareas ────────────────────────────────────────────────────────────────
  const tasks: Array<[string, string, TaskPriority, TaskStatus, number | null, number]> = [
    ['Reparar cerca del Potrero 3', 'Dos postes caídos en el costado norte', 'HIGH', 'PENDING', -2, 2],
    ['Revisar bebedero Potrero 5', 'Flotador dañado', 'MEDIUM', 'IN_PROGRESS', 1, 3],
    ['Pesar novillos de ceba', 'Pesaje mensual del lote CEBA-01', 'MEDIUM', 'PENDING', 3, 3],
    ['Fumigar corrales', 'Control de moscas', 'LOW', 'PENDING', 6, 3],
    ['Desparasitar terneros', 'Ivermectina según peso', 'HIGH', 'PENDING', 0, 4],
    ['Limpiar tanque de frío', 'Lavado semanal', 'MEDIUM', 'DONE', -1, 1],
    ['Rotar lote lechero al Potrero 4', 'Potrero 1 cumple el período de ocupación', 'HIGH', 'PENDING', 1, 0],
    ['Cargar diesel a la guadaña', 'Cancelada, ya se tanqueó', 'LOW', 'CANCELLED', -5, 3],
  ];
  const who = [mayordomo, vaquero, vet, ordeñador, vet, ordeñadora, mayordomo, vaquero, capataz];
  for (const [i, t] of tasks.entries()) {
    await prisma.task.create({
      data: {
        organizationId: orgId, farmId: farm1.id, workerId: who[i].id,
        title: t[0], description: t[1], priority: t[2], status: t[3],
        dueDate: t[4] === null ? null : daysAgo(-t[4]),
        completedAt: t[3] === 'DONE' ? daysAgo(1) : null,
      },
    });
  }

  // ─── Socios y distribución de utilidades ───────────────────────────────────
  const partnerDefs = [
    { fullName: 'Hernán Restrepo Vélez', pct: 50, role: 'Socio fundador', taxId: '8301122-4' },
    { fullName: 'Inversiones Sinú S.A.S.', pct: 30, role: 'Inversionista', taxId: '900812345-2' },
    { fullName: 'María Camila Restrepo', pct: 20, role: 'Socia', taxId: '1067123456' },
  ];
  const partners = [];
  for (const p of partnerDefs) {
    partners.push(await prisma.partner.create({
      data: { organizationId: orgId, fullName: p.fullName, taxId: p.taxId, sharePercent: dec(p.pct, 4), role: p.role, email: `${p.fullName.split(' ')[0].toLowerCase()}@ejemplo.co`, joinedAt: daysAgo(900) },
    }));
  }
  const profit = 38_500_000;
  await prisma.profitDistribution.create({
    data: {
      organizationId: orgId, periodLabel: 'Primer semestre 2026', periodFrom: new Date('2026-01-01'), periodTo: new Date('2026-06-30'),
      totalProfit: dec(profit), notes: 'Utilidad repartida según participación',
      shares: { create: partners.map((p, i) => ({ partnerId: p.id, partnerName: p.fullName, sharePercent: dec(partnerDefs[i].pct, 4), amount: dec((profit * partnerDefs[i].pct) / 100) })) },
    },
  });

  // ─── Cumplimiento: guías de movimiento ─────────────────────────────────────
  const guides: Array<{ n: string; ago: number; dest: string; city: string; plate: string; ids: string[]; status: MovementGuideStatus; motive: string }> = [
    { n: 'GSMI-2026-0412', ago: 30, dest: 'Frigorífico Camagüey Ltda.', city: 'Montería', plate: 'TRK-481', ids: steers.slice(0, 4).map((s) => s.id), status: 'COMPLETED', motive: 'Venta a planta de beneficio' },
    { n: 'GSMI-2026-0431', ago: 9, dest: 'Subasta Ganadera de Córdoba', city: 'Cereté', plate: 'SQM-902', ids: steers.slice(4, 7).map((s) => s.id), status: 'IN_TRANSIT', motive: 'Venta en subasta' },
    { n: 'GSMI-2026-0440', ago: 1, dest: 'Finca El Retiro', city: 'Sahagún', plate: 'TRK-215', ids: heifers.slice(0, 3).map((s) => s.id), status: 'ISSUED', motive: 'Traslado entre fincas' },
    { n: 'GSMI-2026-0442', ago: 0, dest: 'Finca Villa Rosa', city: 'Lorica', plate: '', ids: [heifers[5].id], status: 'DRAFT', motive: 'Venta reproductora' },
  ];
  for (const g of guides) {
    await prisma.movementGuide.create({
      data: {
        organizationId: orgId, guideNumber: g.n, guideDate: daysAgo(g.ago), originFarmId: farm1.id,
        destinationName: g.dest, destinationCity: g.city, transporter: 'Transportes Costa Ganadera',
        transporterPlate: g.plate || null, motive: g.motive, animalIds: g.ids, headCount: g.ids.length, status: g.status,
      },
    });
  }

  // ─── Peritajes (usan los schemas globales ya sembrados) ────────────────────
  const schemas = await prisma.peritajeSchema.findMany({ where: { organizationId: null } });
  const byType = (t: string) => schemas.find((s) => s.peritajeType === t);
  const valuation = byType('cattle_valuation');
  const mortality = byType('mortality_inspection');
  if (valuation) {
    await prisma.peritaje.create({
      data: {
        organizationId: orgId, farmId: farm1.id, schemaId: valuation.id, peritajeNumber: 'PER-2026-0007',
        peritoName: 'Andrés Camargo', peritoTaxId: '1070223344', peritajeDate: daysAgo(14), status: PeritajeStatus.SIGNED,
        responses: {
          cliente: 'Hacienda La Esperanza', finca: 'La Esperanza', fecha_visita: daysAgo(14).toISOString().slice(0, 10),
          motivo: 'Garantía bancaria', cantidad_vacas: 22, cantidad_novillas: 8, cantidad_terneros: 6, cantidad_toros: 2, cantidad_mautes: 9,
          raza_predominante: 'Girolando', condicion_corporal: '3.5', estado_sanitario: 'Bueno', plan_vacunal: 'Al día',
          valor_total_estimado: 312_000_000, metodologia: 'Valor de mercado por categoría y peso',
          observaciones_finales: 'Hato en buen estado general.',
        },
      },
    });
  }
  if (mortality) {
    await prisma.peritaje.create({
      data: {
        organizationId: orgId, farmId: farm2.id, animalId: retiro[7].id, schemaId: mortality.id, peritajeNumber: 'PER-2026-0009',
        peritoName: 'Andrés Camargo', peritajeDate: daysAgo(3), status: PeritajeStatus.COMPLETED,
        responses: {
          chapeta: retiro[7].officialTag, raza: 'Brahman', sexo: 'Macho', edad_meses: 22, peso_estimado: 380,
          fecha_muerte: daysAgo(3).toISOString().slice(0, 10), lugar: 'Lote Norte', descubridor: 'Yeison Torres',
          causa_probable: 'Mordedura de ofidio', recomendaciones: 'Control de maleza en cercas del lote.',
        },
      },
    });
    await prisma.peritaje.create({
      data: {
        organizationId: orgId, farmId: farm2.id, schemaId: mortality.id, peritajeNumber: 'PER-2026-0010',
        peritoName: 'Andrés Camargo', peritajeDate: daysAgo(0), status: PeritajeStatus.DRAFT, responses: { lugar: 'Lote Sur' },
      },
    });
  }

  // ─── Notificaciones ────────────────────────────────────────────────────────
  const notes: Array<[NotificationType, NotificationSeverity, string, string, boolean]> = [
    ['WITHHOLD_ACTIVE', 'WARNING', 'Retiro de leche activo', `${lactating[2].animal.name} sigue en retiro por mastitis; no entregar su leche.`, false],
    ['HIGH_SCC', 'CRITICAL', 'Recuento de células somáticas alto', 'El tanque marcó 520.000 cel/ml hace 6 días.', false],
    ['TANK_TEMP_ALERT', 'CRITICAL', 'Temperatura del tanque fuera de rango', 'Lectura de 7,8 °C en el ordeño de la tarde.', false],
    ['LOW_STOCK', 'WARNING', 'Inventario bajo', 'Vacuna aftosa por debajo del mínimo.', false],
    ['VACCINE_DUE', 'INFO', 'Vacunación próxima', 'Brucelosis de 3 novillas vence en 12 días.', false],
    ['BIRTH_EXPECTED', 'INFO', 'Parto esperado', `${cows[16].animal.name} está próxima a parir.`, true],
    ['PADDOCK_REST_READY', 'INFO', 'Potrero listo', 'Potrero 3 · Los Almendros completó su descanso.', true],
    ['TASK_OVERDUE', 'WARNING', 'Tarea vencida', 'Reparar cerca del Potrero 3 venció hace 2 días.', false],
  ];
  for (const [i, n] of notes.entries()) {
    await prisma.notification.create({
      data: {
        organizationId: orgId, farmId: farm1.id, type: n[0], severity: n[1], title: n[2], message: n[3],
        isRead: n[4], readAt: n[4] ? new Date() : null, dedupeKey: `demo-op-${i}`,
        createdAt: new Date(Date.now() - i * 3_600_000 * 5),
      },
    });
  }

  console.log(`✔ Operación demo sembrada en la organización ${org.name}`);
  console.log(`  2 fincas · ${paddocks.length} potreros · ${everyone.length + retiro.length} animales · ${workers.length} trabajadores`);
  console.log('  Login: demo@agrotech.co / Demo2026!');
}

main()
  .catch((e) => {
    console.error('✖ Falló el seed:', e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
