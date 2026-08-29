import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AnimalsService } from './animals.service';
import { AnimalsController } from './animals.controller';
import { FileAccessGuard } from '../../common/guards/file-access.guard';

@Module({
  // JwtModule provee el JwtService con el que FileAccessGuard valida la cookie
  // refresh_token al servir las fotos del ganado.
  imports: [JwtModule.register({})],
  providers: [AnimalsService, FileAccessGuard],
  controllers: [AnimalsController],
  exports: [AnimalsService],
})
export class AnimalsModule {}
