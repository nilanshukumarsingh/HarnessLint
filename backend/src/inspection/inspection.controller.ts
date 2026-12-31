import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { InspectionService } from './inspection.service';

@Controller()
export class InspectionController {
  constructor(private readonly service: InspectionService) {}

  @Get('health')
  health() {
    return this.service.getHealth();
  }

  @Get('configs')
  configs() {
    return this.service.listConfigs();
  }

  @Get('demos')
  demos() {
    return this.service.listDemos();
  }

  @Get('benchmarks')
  benchmarks() {
    return this.service.getBenchmarks();
  }

  @Get('inspections')
  list() {
    return this.service.listHistory();
  }

  @Get('inspections/:id')
  getOne(@Param('id') id: string) {
    return this.service.getById(id);
  }

  @Post('inspections')
  @UseInterceptors(FileInterceptor('file'))
  inspect(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body('demo_id') demoId?: string,
    @Body('config_id') configId?: string,
    @Body('algorithm') algorithm?: string,
  ) {
    return this.service.inspect(file, demoId, configId || 'harness-v1', algorithm || 'BFS');
  }
}
