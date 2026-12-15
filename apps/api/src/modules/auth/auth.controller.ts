import { Body, Controller, ForbiddenException, Get, HttpCode, Logger, Post, Query, Req, Res, UnauthorizedException } from '@nestjs/common';
import { AuthConfig, devLoginRequest, DevLoginRequest, DevPersona } from '@timetrax/shared';
import type { CookieOptions, Request, Response } from 'express';
import { Public } from '../../common/auth/decorators';
import { GOOGLE_STATE_COOKIE, isProduction, issueSession, parseCookies, SESSION_COOKIE, sessionHours, sign, unsign } from '../../common/auth/session';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import type { UserMaster } from '../../db/tables';
import { UsersRepository } from '../../db/repositories';
import { authorizeUrl, exchangeCode, googleConfig, GoogleSignInError, newPendingSignIn, PendingSignIn, verifiedEmail } from './google';

/** Synthetic personas for local sign-in. */
const PERSONAS: DevPersona[] = [
  { userId: 'res01', name: 'Resource 1', role: 'Resource' },
  { userId: 'apprA', name: 'Approver A', role: 'Approver and SR lead' },
  { userId: 'admin1', name: 'Admin 1', role: 'Administrator' },
];

const GOOGLE_PATH = '/api/auth/google';
const cookieBase = (): CookieOptions => ({ httpOnly: true, sameSite: 'lax', secure: isProduction() });
const sessionCookie = (): CookieOptions => ({ ...cookieBase(), path: '/api', maxAge: sessionHours() * 3_600_000 });

@Controller('auth')
export class AuthController {
  private readonly log = new Logger('Auth');

  constructor(private readonly users: UsersRepository) {}

  @Public()
  @Get('config')
  config(): AuthConfig {
    return { google: !!googleConfig(), dev: !isProduction() };
  }

  /** Starts Google sign-in: remembers state, nonce and PKCE verifier in a signed cookie, then redirects. */
  @Public()
  @Get('google/start')
  googleStart(@Query('returnTo') returnTo: string | undefined, @Res() res: Response) {
    const cfg = googleConfig();
    if (!cfg) return res.redirect(302, '/signin?error=sso-off');
    const pending = newPendingSignIn(returnTo);
    res.cookie(GOOGLE_STATE_COOKIE, sign(pending), { ...cookieBase(), path: GOOGLE_PATH, maxAge: 600_000 });
    return res.redirect(302, authorizeUrl(cfg, pending));
  }

  @Public()
  @Get('google/callback')
  async googleCallback(@Query() query: Record<string, string | undefined>, @Req() req: Request, @Res() res: Response) {
    const pending = unsign<PendingSignIn>(parseCookies(req.headers.cookie)[GOOGLE_STATE_COOKIE]);
    res.clearCookie(GOOGLE_STATE_COOKIE, { ...cookieBase(), path: GOOGLE_PATH });
    try {
      const cfg = googleConfig();
      if (!cfg) throw new GoogleSignInError('failed', 'Google sign-in is not configured.');
      if (query.error) throw new GoogleSignInError(query.error === 'access_denied' ? 'cancelled' : 'failed', `Google returned ${query.error}.`);
      if (!pending || !query.state || pending.state !== query.state || !query.code) throw new GoogleSignInError('failed', 'Missing or stale sign-in state.');

      const idToken = await exchangeCode(cfg, query.code, pending.verifier);
      const user = await this.userForEmail(verifiedEmail(cfg, idToken, pending.nonce));
      res.cookie(SESSION_COOKIE, issueSession(user.usr_ID), sessionCookie());
      return res.redirect(302, pending.returnTo);
    } catch (e) {
      const reason = e instanceof GoogleSignInError ? e.reason : 'failed';
      this.log.warn(`Google sign-in refused (${reason}): ${e instanceof Error ? e.message : String(e)}`);
      return res.redirect(302, `/signin?error=${reason}`);
    }
  }

  /** One active user per email. Inactive matches mean access has ended. */
  private async userForEmail(email: string): Promise<UserMaster> {
    const matches = await this.users.findByEmail(email);
    const active = matches.filter((u) => u.usr_Status === 'Active');
    if (active.length === 1) return active[0]!;
    if (active.length > 1) throw new GoogleSignInError('duplicate', 'More than one active user has this email.');
    throw new GoogleSignInError(matches.length ? 'ended' : 'not-set-up', 'No active user has this email.');
  }

  @Public()
  @Post('sign-out')
  @HttpCode(204)
  signOut(@Res({ passthrough: true }) res: Response) {
    res.clearCookie(SESSION_COOKIE, { ...cookieBase(), path: '/api' });
  }

  @Public()
  @Get('dev-users')
  devUsers(): DevPersona[] {
    this.assertDev();
    return PERSONAS;
  }

  @Public()
  @Post('dev-login')
  @HttpCode(204)
  async devLogin(@Body(new ZodValidationPipe(devLoginRequest)) body: DevLoginRequest, @Res({ passthrough: true }) res: Response) {
    this.assertDev();
    const user = await this.users.findById(body.userId);
    if (!user) throw new UnauthorizedException("Your account isn't set up in Timetrax yet.");
    if (user.usr_Status !== 'Active') throw new UnauthorizedException('Your Timetrax access has ended.');
    res.cookie(SESSION_COOKIE, issueSession(user.usr_ID), sessionCookie());
  }

  private assertDev() {
    if (isProduction()) throw new ForbiddenException('Development sign-in is off.');
  }
}
