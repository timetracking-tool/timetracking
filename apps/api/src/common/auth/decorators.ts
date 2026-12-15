import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Capability } from '@timetrax/shared';
import type { UserMaster } from '../../db/tables';

export const IS_PUBLIC = 'isPublic';
export const REQUIRED_CAPABILITY = 'requiredCapability';

/** Skips authentication for a route. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Requires a capability from GET /me (e.g. 'admin'). */
export const RequireCapability = (capability: Capability) => SetMetadata(REQUIRED_CAPABILITY, capability);

export interface RequestWithUser {
  user: UserMaster;
  capabilities: Capability[];
  method: string;
  headers: Record<string, string | undefined>;
}

/** The signed-in user (UserMaster row). Never taken from the request body. */
export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): UserMaster => ctx.switchToHttp().getRequest<RequestWithUser>().user,
);
