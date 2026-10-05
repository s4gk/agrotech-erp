-- Lindero de la finca (GeoJSON) y su área medida. Aditivo: columnas nulas.
ALTER TABLE "farms" ADD COLUMN "boundary" JSONB;
ALTER TABLE "farms" ADD COLUMN "boundary_area_ha" DECIMAL(12,4);
