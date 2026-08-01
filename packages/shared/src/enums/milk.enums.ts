export enum MilkingShift {
  AM = 'AM',
  PM = 'PM',
  THIRD = 'THIRD',
}

export enum MilkingMethod {
  MANUAL = 'MANUAL',
  MACHINE = 'MACHINE',
  ROBOT = 'ROBOT',
}

export enum MilkingSessionStatus {
  OPEN = 'OPEN',
  CLOSED = 'CLOSED',
  VOID = 'VOID',
}

export enum LactationStatus {
  LACTATING = 'LACTATING',
  DRY = 'DRY',
  CLOSED = 'CLOSED',
}

export enum MilkDiscardReason {
  ANTIBIOTIC = 'ANTIBIOTIC',
  MASTITIS = 'MASTITIS',
  COLOSTRUM = 'COLOSTRUM',
  HIGH_SCC = 'HIGH_SCC',
  OTHER = 'OTHER',
}
