import { Body, Controller, ForbiddenException, Get, Post, UnauthorizedException } from '@nestjs/common';
import { devLoginRequest, DevLoginRequest, DevLoginResponse, DevPersona } from '@timetrax/shared';
import { Public } from '../../common/auth/decorators';
import { issueDevToken } from '../../common/auth/dev-token';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { UsersRepository } from '../../db/repositories';

/** Synthetic personas for local sign-in until SSO is connected. */
const PERSONAS: DevPersona[] = [
  { userId: 'res01', name: 'Resource 1', role: 'Resource on 5 projects' },
  { userId: 'apprA', name: 'Approver A', role: 'Approver and SR lead' },
  { userId: 'admin1', name: 'Admin 1', role: 'Administrator' },
];

@Controller('auth')
export class AuthController {
  constructor(private readonly users: UsersRepository) {}

  @Public()
  @Get('dev-users')
  devUsers(): DevPersona[] {
    this.assertDev();
    return PERSONAS;
  }

  @Public()
  @Post('dev-login')
  async devLogin(@Body(new ZodValidationPipe(devLoginRequest)) body: DevLoginRequest): Promise<DevLoginResponse> {
    this.assertDev();
    const user = await this.users.findById(body.userId);
    if (!user) throw new UnauthorizedException("Your account isn't set up in Timetrax yet.");
    if (user.usr_Status !== 'Active') throw new UnauthorizedException('Your Timetrax access has ended.');
    return { token: issueDevToken(user.usr_ID) };
  }

  private assertDev() {
    if (process.env.NODE_ENV === 'production') throw new ForbiddenException('Development sign-in is off.');
  }
}
