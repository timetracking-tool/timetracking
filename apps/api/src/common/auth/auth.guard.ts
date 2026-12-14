import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Capability } from '@timetrax/shared';
import { UsersRepository } from '../../db/repositories';
import { AccessService } from './access.service';
import { IS_PUBLIC, REQUIRED_CAPABILITY, RequestWithUser } from './decorators';
import { readDevToken } from './dev-token';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly users: UsersRepository,
    private readonly access: AccessService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const req = ctx.switchToHttp().getRequest<RequestWithUser>();
    const token = req.headers.authorization?.replace(/^Bearer\s+/i, '') ?? '';
    const userId = readDevToken(token);
    const user = userId ? await this.users.findById(userId) : undefined;
    if (!user) throw new UnauthorizedException('Sign in to carry on.');
    if (user.usr_Status !== 'Active') throw new UnauthorizedException('Your Timetrax access has ended.');

    req.user = user;
    req.capabilities = await this.access.capabilitiesOf(user);

    const required = this.reflector.getAllAndOverride<Capability>(REQUIRED_CAPABILITY, targets);
    if (required && !req.capabilities.includes(required)) {
      throw new ForbiddenException('You don’t have access to this.');
    }
    return true;
  }
}
