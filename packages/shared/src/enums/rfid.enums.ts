export enum RfidTagClass {
  PASSIVE = 'PASSIVE',
  ACTIVE = 'ACTIVE',
}

export enum RfidTagType {
  EAR_ELECTRONIC = 'EAR_ELECTRONIC',
  EAR_DUAL = 'EAR_DUAL',
  RUMINAL_BOLUS = 'RUMINAL_BOLUS',
  PERMANENT = 'PERMANENT',
  ACTIVE_TAG = 'ACTIVE_TAG',
  SMART_COLLAR = 'SMART_COLLAR',
  ACTIVITY_SENSOR = 'ACTIVITY_SENSOR',
  TEMP_SENSOR = 'TEMP_SENSOR',
}

export enum RfidTagStatus {
  ACTIVE = 'ACTIVE',
  RETIRED = 'RETIRED',
  LOST = 'LOST',
  DAMAGED = 'DAMAGED',
  BLOCKED = 'BLOCKED',
}

export enum RfidAssignmentEndReason {
  REPLACED = 'REPLACED',
  LOST = 'LOST',
  SOLD = 'SOLD',
  DEATH = 'DEATH',
  ERROR = 'ERROR',
  /** Trasladada a OTRO animal a propósito (distinto de ERROR). */
  REASSIGNED = 'REASSIGNED',
}

export enum RfidVendor {
  ZEBRA = 'ZEBRA',
  GALLAGHER = 'GALLAGHER',
  ALLFLEX = 'ALLFLEX',
  DATAMARS = 'DATAMARS',
  GENERIC = 'GENERIC',
}

export enum RfidCaptureMethod {
  USB_HID = 'USB_HID',
  BLUETOOTH = 'BLUETOOTH',
  VENDOR_API = 'VENDOR_API',
  FIXED = 'FIXED',
  MANUAL = 'MANUAL',
}

export enum RfidMountType {
  CORRAL = 'CORRAL',
  SCALE = 'SCALE',
  GATE = 'GATE',
  RACE = 'RACE',
  HANDHELD = 'HANDHELD',
  MOBILE = 'MOBILE',
}

export enum RfidReaderStatus {
  ONLINE = 'ONLINE',
  OFFLINE = 'OFFLINE',
  RECONNECTING = 'RECONNECTING',
  ERROR = 'ERROR',
  DISABLED = 'DISABLED',
}

export enum RfidLocationPurpose {
  SCALE = 'SCALE',
  GATE = 'GATE',
  CORRAL = 'CORRAL',
  RACE = 'RACE',
  WATER_POINT = 'WATER_POINT',
  OTHER = 'OTHER',
}

export enum RfidReadOutcome {
  RESOLVED = 'RESOLVED',
  UNKNOWN_TAG = 'UNKNOWN_TAG',
  UNASSIGNED = 'UNASSIGNED',
  DUPLICATE = 'DUPLICATE',
  INVALID = 'INVALID',
}

export enum RfidOperation {
  LOOKUP = 'LOOKUP',
  WEIGHING = 'WEIGHING',
  HEALTH = 'HEALTH',
  REPRO = 'REPRO',
  PADDOCK_IO = 'PADDOCK_IO',
  INVENTORY = 'INVENTORY',
}

export enum RfidAlertType {
  UNKNOWN_TAG = 'UNKNOWN_TAG',
  DUPLICATE = 'DUPLICATE',
  READER_OFFLINE = 'READER_OFFLINE',
  CLONE_SUSPECTED = 'CLONE_SUSPECTED',
  LOW_BATTERY = 'LOW_BATTERY',
  MISSING_ANIMAL = 'MISSING_ANIMAL',
  ANOMALOUS_MOVEMENT = 'ANOMALOUS_MOVEMENT',
}

export enum RfidAlertSeverity {
  INFO = 'INFO',
  WARNING = 'WARNING',
  CRITICAL = 'CRITICAL',
}

export enum RfidLogLevel {
  DEBUG = 'DEBUG',
  INFO = 'INFO',
  WARN = 'WARN',
  ERROR = 'ERROR',
}
