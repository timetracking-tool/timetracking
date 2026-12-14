import { Controller, Get, Req } from '@nestjs/common';
import type { RequestWithUser } from '../../common/auth/decorators';
import { HomeService } from './home.service';

@Controller('home')
export class HomeController {
  constructor(private readonly homeService: HomeService) {}

  @Get()
  home(@Req() req: RequestWithUser) {
    return this.homeService.home(req.user, req.capabilities.includes('approver'));
  }
}
