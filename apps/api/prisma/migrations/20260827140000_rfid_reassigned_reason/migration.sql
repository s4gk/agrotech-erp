-- Motivo explícito para el traslado de una chapeta de un animal a otro.
-- Antes esto se guardaba como ERROR, que mezclaba "el sistema se equivocó" con
-- "alguien movió la chapeta a propósito" — y son cosas distintas al auditar.
ALTER TYPE "RfidAssignmentEndReason" ADD VALUE IF NOT EXISTS 'REASSIGNED';
