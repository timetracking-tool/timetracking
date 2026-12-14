import { Body, Controller, Get, Put, Req } from '@nestjs/common';
import { preferences, Preferences } from '@timetrax/shared';
import { CurrentUser, RequestWithUser } from '../../common/auth/decorators';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import type { UserMaster } from '../../db/tables';
import { MeService } from './me.service';

@Controller('me')
export class MeController {
  constructor(private readonly meService: MeService) {}

  @Get()
  me(@Req() req: RequestWithUser) {
    return this.meService.me(req.user, req.capabilities);
  }

  @Put('preferences')
  savePreferences(@CurrentUser() user: UserMaster, @Body(new ZodValidationPipe(preferences)) body: Preferences) {
    return this.meService.savePreferences(user.usr_ID, body);
  }
}
