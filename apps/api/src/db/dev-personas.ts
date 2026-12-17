import type { DevPersona } from '@timetrax/shared';

/** Personas offered by development sign-in; the memory seed replaces them when it loads exports. */
let personas: DevPersona[] = [
  { userId: 'res01', name: 'John Doe', role: 'Resource' },
  { userId: 'apprA', name: 'Joe Bloggs', role: 'Approver and SR lead' },
  { userId: 'admin1', name: 'Erika Mustermann', role: 'Administrator' },
];

export const devPersonas = (): DevPersona[] => personas;

export function setDevPersonas(list: DevPersona[]) {
  personas = list;
}
