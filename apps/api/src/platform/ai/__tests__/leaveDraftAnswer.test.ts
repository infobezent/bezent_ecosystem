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
      label: 'Review leave request',
      path: '/ess/leave?apply=1&from=2026-12-19&to=2026-12-19&type=sick',
    });
    expect(res.reply).toContain('nothing is sent until you do');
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
