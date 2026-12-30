import { describe, it, expect } from 'vitest';
import { AiAssistantService } from '../service/aiAssistant.service.js';

const scope = {
  permissions: ['ess.leave.apply', 'ess.leave.view'],
  workspaces: ['ess'],
} as never;

describe('assistant leave draft', () => {
  const service = new AiAssistantService();

  it('turns "sick tomorrow" into a prefilled request link', () => {
    const res = service.answerLocally(scope, 'sick tomorrow', 'strict_local', '2026-12-18');
    expect(res.suggestedActions[0]).toEqual({
      label: 'Open full form',
      path: '/ess/leave?apply=1&from=2026-12-19&to=2026-12-19&type=sick',
    });
    expect(res.reply).toContain('nothing is sent until you do');
    expect(res.card).toEqual({
      type: 'leave_request',
      from: '2026-12-19',
      to: '2026-12-19',
      leaveType: 'sick',
    });
  });

  it('never offers a card without access to Apply Leave, or for someone else’s action', () => {
    const viewOnly = { permissions: ['ess.leave.view'], workspaces: ['ess'] } as never;
    const ask = (who: never, q: string) =>
      service.answerLocally(who, q, 'strict_local', '2026-12-18').card;
    expect(ask(viewOnly, 'sick leave tomorrow')).toBeUndefined();
    expect(ask(scope, 'approve leave tomorrow')).toBeUndefined();
    expect(ask(scope, 'I was on leave on monday')).toBeUndefined();
  });

  it('keeps explanations for questions', () => {
    const res = service.answerLocally(
      scope,
      'how do I apply for leave tomorrow',
      'strict_local',
      '2026-12-18',
    );
    expect(res.suggestedActions.some((a) => a.path.includes('apply=1'))).toBe(false);
  });
});
