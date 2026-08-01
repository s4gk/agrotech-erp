import { ApiProperty } from '@nestjs/swagger';

/**
 * Forma de respuesta del estado derivado del agregado Animal (reductor).
 * Modela exactamente la interfaz `AnimalState` de `apply-animal-event.ts`.
 * Usado en los endpoints stateAt (time-travel), snapshot, reconcile y
 * clinicalHistory (campo derivedState).
 */
export class AnimalStateResponseDto {
  @ApiProperty()
  exists!: boolean;

  @ApiProperty({ enum: ['ALIVE', 'SOLD', 'DEAD'] })
  lifecycle!: string;

  @ApiProperty()
  bornOnFarm!: boolean;

  @ApiProperty({ required: false, nullable: true })
  birthDate?: string | null;

  @ApiProperty({ required: false, nullable: true, enum: ['MALE', 'FEMALE'] })
  sex?: string | null;

  @ApiProperty({ required: false, nullable: true })
  breed?: string | null;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  damId?: string | null;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  sireId?: string | null;

  @ApiProperty({ required: false, nullable: true, type: Number })
  currentWeightKg?: number | null;

  @ApiProperty({ required: false, nullable: true })
  lastWeightDate?: string | null;

  @ApiProperty({ required: false, nullable: true, type: Number })
  gmdKgDay?: number | null;

  @ApiProperty()
  weighingsCount!: number;

  @ApiProperty({
    required: false,
    nullable: true,
    enum: ['VACIA', 'SERVIDA', 'PRENADA_CONFIRMADA', 'LACTANTE', 'HORRA_SECA'],
  })
  reproStatus?: string | null;

  @ApiProperty({ required: false, nullable: true })
  lastServiceDate?: string | null;

  @ApiProperty({ required: false, nullable: true, enum: ['INSEMINATION', 'NATURAL_MATING'] })
  lastServiceType?: string | null;

  @ApiProperty()
  calvings!: number;

  @ApiProperty()
  lactationNumber!: number;

  @ApiProperty()
  vaccinationsCount!: number;

  @ApiProperty()
  treatmentsCount!: number;

  @ApiProperty({ type: [String] })
  activeDiseases!: string[];

  @ApiProperty({ required: false, nullable: true })
  milkWithholdUntil?: string | null;

  @ApiProperty({ required: false, nullable: true })
  meatWithholdUntil?: string | null;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  currentFarmId?: string | null;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  currentPaddockId?: string | null;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  currentBatchId?: string | null;

  @ApiProperty({ required: false, nullable: true, enum: ['SALE', 'DEATH'] })
  exitReason?: string | null;

  @ApiProperty({ required: false, nullable: true })
  exitDate?: string | null;

  @ApiProperty()
  eventsApplied!: number;

  @ApiProperty({ required: false, nullable: true })
  lastEventAt?: string | null;
}
