-- Tarifa de IVA en documentos. El MONTO no se almacena como dato independiente
-- que el cliente pueda enviar: se deriva de subtotal × tarifa en el servidor.
-- Guardar la tarifa (y no solo el monto) permite reconstruir el cálculo y
-- reportar el IVA por tarifa, que es como lo pide la declaración.

-- AlterTable
ALTER TABLE "purchases" ADD COLUMN     "tax_rate" DECIMAL(5,2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "sales" ADD COLUMN     "tax_rate" DECIMAL(5,2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "supplies" ADD COLUMN     "default_tax_rate" DECIMAL(5,2) NOT NULL DEFAULT 0;

-- Una tarifa fuera de [0, 100] es siempre un error de captura.
ALTER TABLE "sales"
  ADD CONSTRAINT "sales_tax_rate_range_chk" CHECK ("tax_rate" >= 0 AND "tax_rate" <= 100);
ALTER TABLE "purchases"
  ADD CONSTRAINT "purchases_tax_rate_range_chk" CHECK ("tax_rate" >= 0 AND "tax_rate" <= 100);
ALTER TABLE "supplies"
  ADD CONSTRAINT "supplies_default_tax_rate_range_chk"
  CHECK ("default_tax_rate" >= 0 AND "default_tax_rate" <= 100);

-- Los documentos históricos se registraron sin discriminar impuesto: su total
-- ES la base. Dejarlos con tarifa 0 es lo correcto — inventar un IVA implícito
-- sobre ventas viejas falsearía la declaración.
UPDATE "sales" SET "subtotal" = "total_amount" WHERE "subtotal" = 0;
