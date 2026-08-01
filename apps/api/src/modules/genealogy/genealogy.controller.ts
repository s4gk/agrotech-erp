import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiOkResponse,
} from '@nestjs/swagger';
import { GenealogyService } from './genealogy.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import {
  PedigreeResponseDto,
  InbreedingCoefficientResponseDto,
} from './dto/responses/genealogy.response';

@ApiTags('Genealogy')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller({ path: 'genealogy', version: '1' })
export class GenealogyController {
  constructor(private readonly service: GenealogyService) {}

  @Get('animals/:animalId/pedigree')
  @ApiOperation({ summary: 'Árbol genealógico + coeficiente de consanguinidad de Wright' })
  @ApiOkResponse({ type: PedigreeResponseDto })
  pedigree(
    @Param('animalId') animalId: string,
    @CurrentUser() user: JwtPayload,
    @Query('generations') generations?: string,
  ) {
    return this.service.pedigree(
      user.organizationId,
      animalId,
      generations ? Math.min(+generations, 6) : 4,
    );
  }

  @Get('animals/:animalId/inbreeding')
  @ApiOperation({ summary: 'Coeficiente de consanguinidad de Wright (F)' })
  @ApiOkResponse({ type: InbreedingCoefficientResponseDto })
  inbreeding(@Param('animalId') animalId: string, @CurrentUser() user: JwtPayload) {
    return this.service.inbreedingCoefficient(user.organizationId, animalId);
  }
}
