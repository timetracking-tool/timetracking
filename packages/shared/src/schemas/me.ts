import { z } from 'zod';

export const capability = z.enum(['resource', 'approver', 'srLead', 'admin']);
export type Capability = z.infer<typeof capability>;

export const preferences = z.object({
  hoursFormat: z.enum(['decimal', 'hm']),
  theme: z.enum(['auto', 'light', 'dark']),
  density: z.enum(['comfortable', 'compact']),
  landing: z.enum(['home', 'time']),
});
export type Preferences = z.infer<typeof preferences>;

export const me = z.object({
  userId: z.string(),
  name: z.string(),
  email: z.string().nullable(),
  type: z.string(),
  manager: z.string().nullable(),
  capabilities: z.array(capability),
  pendingApprovals: z.number(),
  preferences,
  /** Projects pinned to the top of Choose projects. */
  favouriteProjects: z.array(z.number().int()),
});
export type Me = z.infer<typeof me>;

/** Which sign-in methods the API offers. */
export const authConfig = z.object({
  google: z.boolean(),
  /** Development personas; never in production. */
  dev: z.boolean(),
});
export type AuthConfig = z.infer<typeof authConfig>;

/** Development-only sign-in as a sample persona. */
export const devLoginRequest = z.object({ userId: z.string().min(1) });
export type DevLoginRequest = z.infer<typeof devLoginRequest>;

export const devPersona = z.object({
  userId: z.string(),
  name: z.string(),
  role: z.string(),
});
export type DevPersona = z.infer<typeof devPersona>;
