import { StatusCode } from '@timetrax/shared';
import { describe, expect, it } from 'vitest';
import { compactRoute, isPaid, toSlots, WorkflowService } from './workflow.service';

// afterApprove is pure; the repositories aren't touched.
const workflow = new WorkflowService(null as never, null as never);

describe('afterApprove', () => {
  const route = ['apprA', 'apprB', 'apprC'];

  it('moves to the next level while approvers remain', () => {
    expect(workflow.afterApprove(StatusCode.Submitted, route)).toEqual({ code: 30, next: 'apprB' });
    expect(workflow.afterApprove(30, route)).toEqual({ code: 40, next: 'apprC' });
  });

  it('approves after the last approver', () => {
    expect(workflow.afterApprove(40, route)).toEqual({ code: StatusCode.Approved, next: null });
    expect(workflow.afterApprove(StatusCode.Submitted, ['apprA'])).toEqual({ code: StatusCode.Approved, next: null });
  });
});

describe('route helpers', () => {
  it('compacts blank slots and pads back to five', () => {
    expect(compactRoute(['apprA ', null, '', 'apprB', null])).toEqual(['apprA', 'apprB']);
    expect(toSlots(['apprA'])).toEqual(['apprA', null, null, null, null]);
  });

  it('treats empty and N as unpaid', () => {
    expect(isPaid(null)).toBe(false);
    expect(isPaid(' n ')).toBe(false);
    expect(isPaid('Y')).toBe(true);
  });
});
