import { ServidorController } from './servidor.controller';

describe('ServidorController', () => {
  it('se identifica sin exponer datos de la organización', () => {
    expect(new ServidorController().identificar()).toEqual({ app: 'agrotech-erp', api: 1 });
  });
});
