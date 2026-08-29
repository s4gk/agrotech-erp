/**
 * Glosario de la finca.
 *
 * La aplicación está llena de siglas que un zootecnista da por sabidas y un
 * ganadero no tiene por qué conocer: GMD, IEP, YTD, NDT, PC. La auditoría
 * "Recorrido del ganadero" las señaló una por una. En vez de repartir las
 * explicaciones por las pantallas —donde se copian mal y envejecen distinto—
 * viven aquí, en un único sitio, y las pantallas las citan por su clave.
 *
 * Reglas de redacción, para que lo que se añada mañana suene igual:
 *   · `titulo` es el nombre largo, sin sigla. La sigla la pone quien lo usa.
 *   · `texto` explica QUÉ es en lenguaje de finca. Nada de "métrica", "KPI",
 *     "indicador agregado". Se habla de vacas, kilos, días y plata.
 *   · `pista` es opcional: cómo se lee el número (qué es bueno, qué es malo).
 *     Solo va cuando hay una referencia honesta que dar.
 */

export interface TerminoGlosario {
  /** Cómo se muestra en el encabezado de la ayuda. */
  titulo: string;
  /** Qué es, en lenguaje de finca. */
  texto: string;
  /** Cómo se lee el número. Opcional: solo si hay una referencia real. */
  pista?: string;
}

export const GLOSARIO = {
  gmd: {
    titulo: 'GMD — ganancia media diaria',
    texto:
      'Los gramos o kilos que el animal engorda cada día, en promedio, entre un pesaje y el siguiente. Se saca dividiendo los kilos que subió entre los días que pasaron.',
    pista: 'En ceba de doble propósito se suele buscar entre 0,4 y 0,8 kg por día.',
  },
  iep: {
    titulo: 'IEP — intervalo entre partos',
    texto:
      'Los días que pasan entre un parto y el siguiente de la misma vaca. Es la forma más directa de ver si el hato está pariendo seguido o se está atrasando.',
    pista: 'Cuanto más cerca de 365 días, mejor: una cría por vaca y por año.',
  },
  cargaAnimal: {
    titulo: 'Carga animal',
    texto:
      'Cuántas cabezas hay por hectárea. Se calcula con el total de animales de la finca dividido entre las hectáreas registradas.',
    pista:
      'Muy alta agota el pasto; muy baja deja potrero sin aprovechar. Depende del pasto y del agua de cada finca.',
  },
  ytd: {
    titulo: 'En lo que va del año',
    texto:
      'La suma desde el 1 de enero hasta hoy. En los informes aparece a veces como "YTD", que es la sigla en inglés de lo mismo.',
  },
  ndt: {
    titulo: 'NDT — nutrientes digestibles totales',
    texto:
      'La energía que el animal realmente aprovecha del alimento, en porcentaje. Un pasto con más NDT alimenta más por bocado.',
    pista: 'Un pasto de corte anda por 55–60 %; un concentrado, por encima de 70 %.',
  },
  pc: {
    titulo: 'PC — proteína cruda',
    texto:
      'Cuánta proteína trae el alimento, en porcentaje. Es lo que sostiene el crecimiento, la preñez y la producción de leche.',
    pista: 'Una vaca en ordeño necesita una ración cercana al 14–16 % de proteína.',
  },
  curvaWood: {
    titulo: 'Curva de Wood',
    texto:
      'La forma típica de una lactancia: la vaca sube de leche las primeras semanas, llega a un pico y va bajando hasta el secado. La curva de Wood es la línea suave que se ajusta a los ordeños reales para ver ese recorrido sin el ruido del día a día.',
    pista:
      'Sirve para dos cosas: saber si una vaca ya pasó su pico y estimar cuánto va a dar el resto de la lactancia.',
  },
  margenNeto: {
    titulo: 'Margen neto',
    texto:
      'De cada cien pesos que entraron, cuántos quedaron después de pagar todo. Es la utilidad dividida entre los ingresos, en porcentaje.',
    pista: 'En negativo significa que la finca está gastando más de lo que le entra.',
  },
  utilidadNeta: {
    titulo: 'Utilidad neta',
    texto:
      'Lo que quedó de plata: todo lo que entró menos todo lo que salió en el periodo. No descuenta impuestos ni depreciación.',
  },
  kilosEnPie: {
    titulo: 'Kilos de ganado en pie',
    texto:
      'La suma del último peso conocido de todos los animales vivos de la finca. Es el ganado que hoy está en el potrero, no lo que se ha vendido.',
    pista: 'Solo cuenta los animales que tienen algún pesaje registrado.',
  },
  tasaPrenez: {
    titulo: 'Tasa de preñez',
    texto:
      'De cada cien hembras, cuántas están preñadas hoy según los diagnósticos registrados.',
  },
  loteAnimales: {
    titulo: 'Lote de animales',
    texto:
      'Un grupo de animales que se maneja junto: la ceba del norte, las novillas de levante, el grupo de destete. Nada que ver con el lote de un frasco de medicamento.',
  },
  loteMedicamento: {
    titulo: 'Lote del medicamento',
    texto:
      'El número que trae impreso el frasco o el empaque del biológico. Identifica la tanda de fabricación y es lo que pide el ICA si hay que rastrear una reacción.',
  },
  retiroLeche: {
    titulo: 'Tiempo de retiro',
    texto:
      'Los días que hay que esperar después de aplicar un medicamento antes de poder vender la leche o la carne de ese animal. Lo fija el fabricante y lo exige el ICA.',
  },
} as const satisfies Record<string, TerminoGlosario>;

export type ClaveGlosario = keyof typeof GLOSARIO;

/** Los términos de una pantalla, en el orden en que se quieren listar. */
export function terminos(...claves: ClaveGlosario[]): Array<TerminoGlosario & { clave: ClaveGlosario }> {
  return claves.map((clave) => ({ clave, ...GLOSARIO[clave] }));
}
