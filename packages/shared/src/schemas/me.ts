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
});
export type Me = z.infer<typeof me>;

/** Dev-only sign-in until SSO is wired. */
export const devLoginRequest = z.object({ userId: z.string().min(1) });
export type DevLoginRequest = z.infer<typeof devLoginRequest>;

export const devLoginResponse = z.object({ token: z.string() });
export type DevLoginResponse = z.infer<typeof devLoginResponse>;

export const devPersona = z.object({
  userId: z.string(),
  name: z.string(),
  role: z.string(),
});
export type DevPersona = z.infer<typeof devPersona>;
