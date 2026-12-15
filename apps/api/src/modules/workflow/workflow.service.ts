import { Injectable } from '@nestjs/common';
import {
  approvalLevel,
  DocStatus,
  PersonRef,
  StatusCode,
  StatusInfo,
  statusFromCode,
  TimelineStep,
} from '@timetrax/shared';
import { RouteLogRepository, UsersRepository } from '../../db/repositories';
import type { RouteApproval, RouteLog } from '../../db/tables';
import { timestampOrNull } from '../../common/dates';

/** Route columns as they appear on a header (tsh_Route1..5 / exh_Route1..5) or RouteApproval. */
export type RouteSlots = [string | null, string | null, string | null, string | null, string | null];

export const routeOfApproval = (r: RouteApproval | undefined): string[] =>
  r ? compactRoute([r.rta_Route1, r.rta_Route2, r.rta_Route3, r.rta_Route4, r.rta_Route5]) : [];

export const compactRoute = (slots: (string | null)[]): string[] =>
  slots.map((s) => s?.trim() ?? '').filter((s) => s.length > 0);

export const toSlots = (route: string[]): RouteSlots =>
  [0, 1, 2, 3, 4].map((i) => route[i] ?? null) as RouteSlots;

export type DocKind = 'T' | 'E';

/**
 * Submit/approve/reject mechanics. The legacy ASP source wasn't available, so the
 * transitions are inferred from the status codes: 20 waits on Route1, 30 on Route2 …
 * 60 on Route5, 90 approved, 15 rejected (see data-model §6).
 */
@Injectable()
export class WorkflowService {
  constructor(
    private readonly users: UsersRepository,
    private readonly routeLog: RouteLogRepository,
  ) {}

  async names(): Promise<Map<string, string>> {
    const users = await this.users.findAll();
    return new Map(users.map((u) => [u.usr_ID, u.usr_Name]));
  }

  people(ids: string[], names: Map<string, string>): PersonRef[] {
    return ids.map((id) => ({ id, name: names.get(id) ?? id }));
  }

  statusInfo(
    code: number | null,
    route: string[],
    next: string | null,
    paidFlag: string | null,
    names: Map<string, string>,
  ): StatusInfo {
    const status = statusFromCode(code);
    const waiting = status === 'submitted' || status === 'inApproval';
    return {
      status,
      code,
      paid: isPaid(paidFlag),
      step: waiting && code != null ? approvalLevel(code) : null,
      steps: route.length,
      nextApprover: waiting && next ? (names.get(next.trim()) ?? next.trim()) : null,
    };
  }

  /** Status and next approver after the current approver approves. */
  afterApprove(code: number, route: string[]): { code: number; next: string | null } {
    const level = approvalLevel(code);
    const nextApprover = route[level];
    if (nextApprover) return { code: StatusCode.Submitted + level * 10, next: nextApprover };
    return { code: StatusCode.Approved, next: null };
  }

  async log(kind: DocKind, docId: number, routeId: number | null, from: number | null, to: number, approver: string | null) {
    const existing = await this.routeLog.findForDocument(docId, kind);
    await this.routeLog.insert({
      rtl_RouteId: String(routeId ?? 0),
      rtl_RouteNo: existing.length + 1,
      rtl_Date: new Date(),
      rtl_FromStatus: from,
      rtl_ToStatus: to,
      rtl_ApproverId: approver,
      rtl_ApprovalId: docId,
      rtl_ApprovalType: kind,
    });
  }

  /** Submitted → each approver → Approved, from the copied route and RouteLog. */
  async timeline(
    kind: DocKind,
    docId: number,
    code: number | null,
    route: string[],
    submittedDate: Date | null,
    names: Map<string, string>,
  ): Promise<TimelineStep[]> {
    const logs = await this.routeLog.findForDocument(docId, kind);
    const lastSubmit = [...logs].reverse().find((l) => l.rtl_ToStatus === StatusCode.Submitted);
    const since = lastSubmit ? lastSubmit.rtl_Date.getTime() : 0;
    const current = logs.filter((l) => l.rtl_Date.getTime() >= since);
    const status = statusFromCode(code);
    const submitted = status !== 'notStarted' && status !== 'draft';

    const steps: TimelineStep[] = [
      {
        label: 'Submitted',
        who: null,
        at: submitted ? timestampOrNull(lastSubmit?.rtl_Date ?? submittedDate) : null,
        state: submitted ? 'done' : 'todo',
      },
    ];

    const rejection = status === 'rejected' ? findRejection(current) : undefined;
    const rejectedLevel = rejection?.rtl_FromStatus != null ? approvalLevel(rejection.rtl_FromStatus) : null;
    const waitingLevel = status === 'submitted' || status === 'inApproval' ? approvalLevel(code!) : null;

    route.forEach((approverId, i) => {
      const level = i + 1;
      const name = names.get(approverId) ?? approverId;
      const decided = current.find(
        (l) =>
          (l.rtl_FromStatus ?? 0) >= StatusCode.Submitted &&
          approvalLevel(l.rtl_FromStatus!) === level &&
          l.rtl_ToStatus !== StatusCode.Rejected,
      );
      if (rejectedLevel === level) {
        steps.push({ label: `${name} rejected`, who: name, at: timestampOrNull(rejection!.rtl_Date), state: 'rejected' });
      } else if (status === 'approved' || (waitingLevel !== null && level < waitingLevel) || (rejectedLevel !== null && level < rejectedLevel)) {
        steps.push({ label: `${name} approved`, who: name, at: timestampOrNull(decided?.rtl_Date), state: 'done' });
      } else if (waitingLevel === level) {
        steps.push({ label: name, who: name, at: timestampOrNull(current.at(-1)?.rtl_Date ?? submittedDate), state: 'current' });
      } else {
        steps.push({ label: name, who: name, at: null, state: 'todo' });
      }
    });

    steps.push({
      label: 'Approved',
      who: null,
      at: status === 'approved' ? timestampOrNull(current.at(-1)?.rtl_Date) : null,
      state: status === 'approved' ? 'done' : 'todo',
    });
    return steps;
  }
}

/** Why a document can't be recalled (NF-11: only at status 20). */
export function recallRefusal(status: DocStatus): string {
  if (status === 'inApproval' || status === 'approved') return 'An approver has already acted on it, so it can’t be recalled.';
  if (status === 'rejected') return 'It was sent back, so you can edit it already.';
  return 'Only submitted items can be recalled.';
}

/** The paid literal isn't determined; anything other than 'N' or empty counts as paid. */
export function isPaid(flag: string | null): boolean {
  const v = flag?.trim().toUpperCase() ?? '';
  return v !== '' && v !== 'N' && v !== 'NO';
}

function findRejection(logs: RouteLog[]): RouteLog | undefined {
  return [...logs].reverse().find((l) => l.rtl_ToStatus === StatusCode.Rejected);
}
