// El archivo que manda un ganadero no es un CSV de laboratorio: sale de Excel en
// español, con ';', fechas dd/mm/aaaa, tildes en las cabeceras y una fila en
// blanco al final. Estos tests fijan exactamente eso.
import { AnimalSex } from '@agrotech/shared';
import {
  claveChapeta,
  construirFila,
  detectarSeparador,
  mapearCabecera,
  parsearCsv,
  parsearFecha,
  parsearMatriz,
  parsearNumero,
  parsearSexo,
  partirLineaCsv,
} from './animal-import';

describe('animal-import', () => {
  describe('partirLineaCsv', () => {
    it('respeta las comas que van dentro de comillas', () => {
      expect(partirLineaCsv('A-1,"Lucera, la del potrero",Brahman', ',')).toEqual([
        'A-1',
        'Lucera, la del potrero',
        'Brahman',
      ]);
    });

    it('trata "" como una comilla escapada', () => {
      expect(partirLineaCsv('a,"dice ""hola""",b', ',')).toEqual(['a', 'dice "hola"', 'b']);
    });

    it('deja celdas vacías donde no hay valor', () => {
      expect(partirLineaCsv('a,,c', ',')).toEqual(['a', '', 'c']);
    });
  });

  describe('detectarSeparador', () => {
    it('reconoce el ; que pone el Excel en español', () => {
      expect(detectarSeparador('Chapeta;Nombre;Sexo;Raza')).toBe(';');
    });

    it('reconoce la coma', () => {
      expect(detectarSeparador('Chapeta,Nombre,Sexo,Raza')).toBe(',');
    });

    it('reconoce el tabulador de un pegado desde la hoja de cálculo', () => {
      expect(detectarSeparador('Chapeta\tNombre\tSexo')).toBe('\t');
    });
  });

  describe('mapearCabecera', () => {
    it('reconoce las cabeceras con tildes, mayúsculas y espacios', () => {
      expect(mapearCabecera(['Chapeta', 'Fecha de Nacimiento', 'SEXO', 'Señas'])).toEqual([
        'officialTag',
        'birthDate',
        'sex',
        'marks',
      ]);
    });

    it('devuelve null en las columnas que no sabe traducir', () => {
      expect(mapearCabecera(['Chapeta', 'Observaciones del veterinario'])).toEqual([
        'officialTag',
        null,
      ]);
    });
  });

  describe('parsearSexo', () => {
    it.each([
      ['H', AnimalSex.FEMALE],
      ['hembra', AnimalSex.FEMALE],
      ['Vaca', AnimalSex.FEMALE],
      ['NOVILLA', AnimalSex.FEMALE],
      ['M', AnimalSex.MALE],
      ['macho', AnimalSex.MALE],
      ['Toro', AnimalSex.MALE],
    ])('entiende "%s"', (entrada, esperado) => {
      expect(parsearSexo(entrada)).toBe(esperado);
    });

    it('devuelve undefined con lo que no reconoce', () => {
      expect(parsearSexo('X')).toBeUndefined();
    });
  });

  describe('parsearFecha', () => {
    it('lee ISO aaaa-mm-dd', () => {
      expect(parsearFecha('2022-03-15')?.toISOString()).toBe('2022-03-15T00:00:00.000Z');
    });

    it('lee dd/mm/aaaa con el DÍA primero, que es como escribe el ganadero', () => {
      // 03/04/2022 tiene que ser 3 de abril, no 4 de marzo.
      expect(parsearFecha('03/04/2022')?.toISOString()).toBe('2022-04-03T00:00:00.000Z');
    });

    it('lee dd-mm-aaaa', () => {
      expect(parsearFecha('15-03-2022')?.toISOString()).toBe('2022-03-15T00:00:00.000Z');
    });

    it('rechaza el 31 de febrero en vez de correrlo a marzo', () => {
      expect(parsearFecha('31/02/2022')).toBeUndefined();
    });

    it('rechaza lo que no es una fecha', () => {
      expect(parsearFecha('marzo del 22')).toBeUndefined();
    });
  });

  describe('parsearNumero', () => {
    it('lee el formato colombiano 1.234,5', () => {
      expect(parsearNumero('1.234,5')).toBe(1234.5);
    });

    it('lee el formato con punto decimal', () => {
      expect(parsearNumero('420.5')).toBe(420.5);
    });

    it('devuelve undefined con texto', () => {
      expect(parsearNumero('gordo')).toBeUndefined();
    });
  });

  describe('construirFila', () => {
    const mapa = mapearCabecera(['Chapeta', 'Sexo', 'Nacimiento', 'Peso']);

    it('exige el sexo', () => {
      const fila = construirFila(2, ['CO-1', '', '', ''], mapa);
      expect(fila.errores).toContain('Falta el sexo (columna "Sexo")');
    });

    it('exige algo con lo que identificar al animal', () => {
      const fila = construirFila(2, ['', 'H', '', ''], mapa);
      expect(fila.errores.some((e) => e.includes('no trae chapeta ni nombre'))).toBe(true);
    });

    it('rechaza una fecha de nacimiento en el futuro', () => {
      const anioQueViene = new Date().getUTCFullYear() + 1;
      const fila = construirFila(2, ['CO-1', 'H', `01/01/${anioQueViene}`, ''], mapa);
      expect(fila.errores.some((e) => e.includes('está en el futuro'))).toBe(true);
    });

    it('rechaza un peso imposible', () => {
      const fila = construirFila(2, ['CO-1', 'H', '', '3500'], mapa);
      expect(fila.errores.some((e) => e.includes('fuera de rango'))).toBe(true);
    });

    it('da por buena una fila completa', () => {
      const fila = construirFila(2, ['CO-1', 'Hembra', '15/03/2022', '420'], mapa);
      expect(fila.errores).toEqual([]);
      expect(fila.officialTag).toBe('CO-1');
      expect(fila.sex).toBe(AnimalSex.FEMALE);
      expect(fila.currentWeightKg).toBe(420);
    });
  });

  describe('parsearCsv', () => {
    it('lee un archivo de Excel español: BOM, ";", tildes y línea en blanco final', () => {
      const csv =
        '﻿Chapeta;Nombre;Sexo;Fecha de Nacimiento;Potrero\r\n' +
        'CO-001;Lucera;Hembra;15/03/2022;La Loma\r\n' +
        'CO-002;Manchado;Macho;01/07/2023;La Loma\r\n' +
        '\r\n';
      const { filas, columnasIgnoradas } = parsearCsv(csv);

      expect(filas).toHaveLength(2);
      expect(columnasIgnoradas).toEqual([]);
      expect(filas[0]).toMatchObject({
        linea: 2,
        officialTag: 'CO-001',
        name: 'Lucera',
        sex: AnimalSex.FEMALE,
        paddockName: 'La Loma',
        errores: [],
      });
      expect(filas[1].sex).toBe(AnimalSex.MALE);
    });

    it('avisa de las columnas que no entiende sin tumbar el archivo', () => {
      const { filas, columnasIgnoradas } = parsearCsv(
        'Chapeta,Sexo,Vitaminas\nCO-1,H,ADE\n',
      );
      expect(columnasIgnoradas).toEqual(['Vitaminas']);
      expect(filas[0].errores).toEqual([]);
    });

    it('numera las líneas como Excel, para poder señalar la fila mala', () => {
      const { filas } = parsearCsv('Chapeta,Sexo\nCO-1,H\nCO-2,zzz\n');
      expect(filas[1].linea).toBe(3);
      expect(filas[1].errores.some((e) => e.includes('Sexo no reconocido'))).toBe(true);
    });

    it('devuelve vacío si el archivo no tiene nada', () => {
      expect(parsearCsv('   \n\n').filas).toEqual([]);
    });
  });

  describe('parsearMatriz', () => {
    it('lee una hoja de cálculo ya extraída', () => {
      const { filas } = parsearMatriz([
        ['Chapeta', 'Sexo', 'Peso'],
        ['A-1', 'Hembra', '380'],
        ['', '', ''],
        ['A-2', 'Macho', '410'],
      ]);
      expect(filas).toHaveLength(2);
      // La línea 3 estaba vacía: se salta pero NO se renumera, para que el
      // número que se le enseña al ganadero cuadre con lo que ve en su Excel.
      expect(filas[1]).toMatchObject({ linea: 4, officialTag: 'A-2' });
    });
  });

  describe('claveChapeta', () => {
    it('iguala "CO 123-456" y "co123456": es la misma chapeta escrita de dos formas', () => {
      expect(claveChapeta('CO 123-456')).toBe(claveChapeta('co123456'));
    });
  });
});
