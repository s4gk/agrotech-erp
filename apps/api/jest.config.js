/** Configuración de tests unitarios con ts-jest. Specs viven junto al código como *.spec.ts. */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  rootDir: 'src',
  testRegex: '.*\\.spec\\.ts$',
  moduleFileExtensions: ['ts', 'js', 'json'],
  clearMocks: true,
  // Resuelve el paquete compartido a su código fuente (sin requerir build previo en tests).
  moduleNameMapper: {
    '^@agrotech/shared$': '<rootDir>/../../../packages/shared/src/index.ts',
  },
};
