import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiOkResponse,
  ApiCreatedResponse,
} from '@nestjs/swagger';
import { NutritionService } from './nutrition.service';
import {
  CreateFeedIngredientDto,
  UpdateFeedIngredientDto,
  BalanceRationDto,
} from './dto/nutrition.dto';
import {
  RequirementPresetDto,
  FeedIngredientResponseDto,
  PaginatedFeedIngredientResponseDto,
  BalanceResultDto,
} from './dto/responses/nutrition.response';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';

@ApiTags('Nutrition')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller({ path: 'nutrition', version: '1' })
export class NutritionController {
  constructor(private readonly service: NutritionService) {}

  @Get('requirements')
  @ApiOperation({ summary: 'Requerimientos nutricionales por categoría (presets)' })
  @ApiOkResponse({ type: RequirementPresetDto, isArray: true })
  requirements() {
    return this.service.requirements();
  }

  @Get('ingredients')
  @ApiOperation({ summary: 'Listar ingredientes/alimentos (sobre { data, meta })' })
  @ApiOkResponse({ type: PaginatedFeedIngredientResponseDto })
  listIngredients(
    @CurrentUser() user: JwtPayload,
    @Query('farmId') farmId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.service.listIngredients(
      user.organizationId,
      farmId,
      page ? +page : undefined,
      limit ? +limit : undefined,
    );
  }

  @Post('ingredients')
  @ApiOperation({ summary: 'Crear ingrediente/alimento' })
  @ApiCreatedResponse({ type: FeedIngredientResponseDto })
  createIngredient(@CurrentUser() user: JwtPayload, @Body() dto: CreateFeedIngredientDto) {
    return this.service.createIngredient(user.organizationId, dto);
  }

  @Patch('ingredients/:id')
  @ApiOperation({ summary: 'Actualizar ingrediente/alimento' })
  @ApiOkResponse({ type: FeedIngredientResponseDto })
  updateIngredient(
    @Param('id') id: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: UpdateFeedIngredientDto,
  ) {
    return this.service.updateIngredient(id, user.organizationId, dto);
  }

  @Delete('ingredients/:id')
  @ApiOperation({ summary: 'Eliminar ingrediente/alimento' })
  @ApiOkResponse({ type: FeedIngredientResponseDto })
  removeIngredient(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.service.removeIngredient(id, user.organizationId);
  }

  @Post('balance')
  @ApiOperation({ summary: 'Formular ración de mínimo costo' })
  @ApiOkResponse({ type: BalanceResultDto })
  balance(@CurrentUser() user: JwtPayload, @Body() dto: BalanceRationDto) {
    return this.service.balance(user.organizationId, dto);
  }
}
