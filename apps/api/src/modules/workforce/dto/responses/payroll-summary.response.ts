import { ApiProperty } from '@nestjs/swagger';

/**
 * Forma de respuesta (contrato Swagger) del resumen mensual de jornales por
 * trabajador. Espeja el objeto computado que devuelve `monthlyPayroll` en
 * WorkforceService. Documenta /api/docs; NO altera el runtime.
 */
export class PayrollSummaryResponseDto {
  @ApiProperty({ format: 'uuid' })
  workerId!: string;

  @ApiProperty()
  fullName!: string;

  @ApiProperty({ required: false, nullable: true })
  role?: string | null;

  @ApiProperty({ type: Number, description: 'Salario base (decimal)' })
  baseSalary!: number;

  @ApiProperty({ type: Number, description: 'Horas regulares del mes' })
  hoursRegular!: number;

  @ApiProperty({ type: Number, description: 'Horas extras del mes' })
  hoursOvertime!: number;

  @ApiProperty({ type: Number, description: 'Horas festivas del mes' })
  hoursHoliday!: number;

  @ApiProperty({ type: Number, description: 'Total de horas trabajadas en el mes' })
  totalHours!: number;

  @ApiProperty({ type: Number, description: 'Número de registros de jornal en el mes' })
  daysWorked!: number;
}
