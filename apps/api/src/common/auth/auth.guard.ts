import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Capability } from '@timetrax/shared';
import { UsersRepository } from '../../db/repositories';
import { AccessService } from './access.service';
import { IS_PUBLIC, REQUIRED_CAPABILITY, RequestWithUser } from './decorators';
import { parseCookies, readSession, SESSION_COOKIE } from './session';

/** Cookie sign-in needs a CSRF check: other sites can't add custom headers without passing CORS. */
export const CSRF_HEADER = 'x-requested-with';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly users: UsersRepository,
    private readonly access: AccessService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    const req = ctx.switchToHttp().getRequest<RequestWithUser>();
    if (!SAFE_METHODS.has(req.method) && req.headers[CSRF_HEADER] !== 'timetrax') {
      throw new ForbiddenException('Request blocked.');
    }
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const userId = readSession(parseCookies(req.headers.cookie)[SESSION_COOKIE]);
    const user = userId ? await this.users.findById(userId) : undefined;
    if (!user) throw new UnauthorizedException('Sign in to continue.');
    if (user.usr_Status !== 'Active') throw new UnauthorizedException('Your Timetrax access has ended.');

    req.user = user;
    req.capabilities = await this.access.capabilitiesOf(user);

    const required = this.reflector.getAllAndOverride<Capability>(REQUIRED_CAPABILITY, targets);
    if (required && !req.capabilities.includes(required)) {
      throw new ForbiddenException('Access denied.');
    }
    return true;
  }
}
