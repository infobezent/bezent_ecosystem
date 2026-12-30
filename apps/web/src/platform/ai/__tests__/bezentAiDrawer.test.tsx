import { describe, it, expect, vi, beforeEach } from 'vitest';
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  BEZENT_AI_QUICK_PROMPTS,
  BezentAiConversationView,
  BezentAiDrawerPanel,
  type BezentAiConversationViewProps,
} from '../BezentAiDrawerPanel';
import {
  aiConversationReducer,
  companionActivity,
  initialAiConversation,
  recentHistory,
  type AiConversationMessage,
} from '../bezentAiConversation';
import {
  UTILITY_CAPABILITIES,
  UtilityDrawerShell,
  getUtilityCapability,
} from '../../utility-drawer';
import { AppShell, type AppShellProps } from '../../../layouts/app-shell';
import { AiAssistantButton } from '../../../layouts/app-shell/AiAssistantButton';
import { sendAiChatMessage } from '../aiAssistantApi';
import type { PolicySettingsHost } from '../PolicyProposalCard';
import { appConfig } from '../../../app/config/env';

// Hoisted above the imports: the chat client uses this stubbed transport.
const authorizedFetch = vi.hoisted(() => vi.fn());
vi.mock('../../auth', () => ({ authorizedFetch }));

type AnyElement = ReactElement<Record<string, unknown>>;

/** Every element in a (non-rendered) element tree, depth first. */
function collect(node: ReactNode, out: AnyElement[] = []): AnyElement[] {
  if (Array.isArray(node)) {
    node.forEach((child) => collect(child, out));
  } else if (isValidElement(node)) {
    const el = node as AnyElement;
    out.push(el);
    collect(el.props.children as ReactNode, out);
  }
  return out;
}

function textOf(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (isValidElement(node)) return textOf((node as AnyElement).props.children as ReactNode);
  return '';
}

function clickByText(tree: ReactNode, text: string): void {
  const match = collect(tree).find(
    (el) =>
      typeof el.props.onClick === 'function' && textOf(el.props.children as ReactNode) === text,
  );
  if (!match) throw new Error(`No clickable element with text "${text}"`);
  (match.props.onClick as () => void)();
}

const CONVERSATION: AiConversationMessage[] = [
  { id: 1, role: 'user', text: 'How do I apply for leave?' },
  {
    id: 2,
    role: 'assistant',
    text: 'To request time off, open Apply for leave.',
    source: 'local',
    actions: [
      { label: 'Apply for leave', path: '/ess/leave' },
      { label: 'My leave calendar', path: '/ess/leave/calendar' },
    ],
  },
  { id: 3, role: 'user', text: 'Is AI enabled for my company?' },
  {
    id: 4,
    role: 'assistant',
    text: 'BEZENT AI is on and may use Google Gemini.',
    source: 'gemini',
    actions: [],
  },
];

function viewProps(
  overrides: Partial<BezentAiConversationViewProps> = {},
): BezentAiConversationViewProps {
  return {
    messages: [],
    pending: false,
    failure: null,
    input: '',
    onInputChange: vi.fn(),
    onAsk: vi.fn(),
    onRetry: vi.fn(),
    onStartOver: vi.fn(),
    onClose: vi.fn(),
    onNavigate: vi.fn(),
    ...overrides,
  };
}

describe('BEZENT AI drawer — rendering', () => {
  it('renders the empty state with every quick-prompt chip and a disabled Send', () => {
    const html = renderToStaticMarkup(
      <BezentAiDrawerPanel onClose={() => {}} onNavigate={() => {}} sendMessage={vi.fn()} />,
    );

    expect(html).toContain('BEZENT AI');
    expect(html).toContain('Hi, I’m BEZENT AI');
    expect(html).toContain('role="log"');
    expect(html).toContain('aria-label="Ask BEZENT AI"');
    for (const prompt of BEZENT_AI_QUICK_PROMPTS) {
      expect(html).toContain(prompt);
    }
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*disabled/);
    expect(html).not.toContain('New conversation');
    expect(html).toContain('Employee records are never sent to Gemini');
    expect(html).not.toContain('style=');
  });

  it('renders the message history, source badges and suggested-page buttons', () => {
    const html = renderToStaticMarkup(
      <BezentAiConversationView {...viewProps({ messages: CONVERSATION })} />,
    );

    expect(html).toContain('How do I apply for leave?');
    expect(html).toContain('To request time off, open Apply for leave.');
    expect(html).toContain('Answered by BEZENT');
    expect(html).toContain('Answered with Gemini');
    expect(html).toContain('Apply for leave');
    expect(html).toContain('My leave calendar');
    expect(html).toContain('aria-label="Suggested pages"');
    expect(html).toContain('New conversation');
    // Quick prompts are part of the empty state only.
    expect(html).not.toContain('Try asking');
  });

  it('shows a loading state while waiting for an answer and blocks sending', () => {
    const html = renderToStaticMarkup(
      <BezentAiConversationView
        {...viewProps({ messages: CONVERSATION.slice(0, 1), pending: true, input: 'next' })}
      />,
    );

    expect(html).toContain('BEZENT AI is thinking…');
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*disabled/);
  });

  it('shows an error with a retry action when the request fails', () => {
    const html = renderToStaticMarkup(
      <BezentAiConversationView
        {...viewProps({
          messages: CONVERSATION.slice(0, 1),
          failure: { message: 'Network is unreachable', question: 'How do I apply for leave?' },
        })}
      />,
    );

    expect(html).toContain('BEZENT AI could not answer');
    expect(html).toContain('Network is unreachable');
    expect(html).toContain('Try again');
  });

  it('renders Gemini-style structured replies with headings, highlights, lists, code and callouts', () => {
    const html = renderToStaticMarkup(
      <BezentAiConversationView
        {...viewProps({
          copiedMessageId: 10,
          onCopyMessage: vi.fn(),
          messages: [
            { id: 9, role: 'user', text: 'How does import work?' },
            {
              id: 10,
              role: 'assistant',
              source: 'gemini',
              actions: [],
              text: [
                '### Bulk Employee Import',
                '1. Open ==Employee import== and upload a `.xlsx` file.',
                '2. Review **Smart import** column matches under Settings → Workforce → AI & Import.',
                '- Rows with errors are skipped safely.',
                '> **Privacy:** Cell values stay inside BEZENT.',
              ].join('\n'),
            },
          ],
        })}
      />,
    );

    expect(html).toContain('<h4 class="bezent-ai-reply__heading">Bulk Employee Import</h4>');
    expect(html).toContain('<mark class="bezent-ai-reply__highlight">Employee import</mark>');
    expect(html).toContain('<code class="bezent-ai-reply__code">.xlsx</code>');
    expect(html).toContain('<strong class="bezent-ai-reply__strong">Smart import</strong>');
    expect(html).toContain(
      '<span class="bezent-ai-reply__path">Settings → Workforce → AI &amp; Import</span>',
    );
    expect(html).toContain('<ol class="bezent-ai-reply__list bezent-ai-reply__list--ordered">');
    expect(html).toContain('<ul class="bezent-ai-reply__list bezent-ai-reply__list--bullet">');
    expect(html).toContain('<aside class="bezent-ai-reply__callout">');
    expect(html).toContain('aria-label="Copied reply"');
    expect(html).not.toContain('style=');
  });
});

describe('BEZENT AI drawer — interactions', () => {
  it('asks the quick prompt that was clicked', () => {
    const props = viewProps();
    const tree = BezentAiConversationView(props);

    clickByText(tree, 'How do I import employees?');

    expect(props.onAsk).toHaveBeenCalledWith('How do I import employees?');
  });

  it('opens the file picker from the policy suggestion', () => {
    const click = vi.fn();
    const fileInputRef = { current: { click } as unknown as HTMLInputElement };
    const tree = BezentAiConversationView(
      viewProps({ fileInputRef, policySettings: {} as PolicySettingsHost }),
    );

    clickByText(tree, 'Upload a policyGet suggested settings to review');

    expect(click).toHaveBeenCalledTimes(1);
  });

  it('hides every way to upload a policy from people who may not', () => {
    const html = renderToStaticMarkup(<BezentAiConversationView {...viewProps()} />);

    expect(html).not.toContain('Upload');
    expect(html).not.toContain('type="file"');
  });

  it('navigates to the path of the suggested action that was clicked', () => {
    const props = viewProps({ messages: CONVERSATION });
    const tree = BezentAiConversationView(props);

    clickByText(tree, 'My leave calendar');

    expect(props.onNavigate).toHaveBeenCalledWith('/ess/leave/calendar');
  });

  it('submits the typed question and retries a failed one', () => {
    const props = viewProps({
      input: 'Where is attendance?',
      failure: { message: 'Timeout', question: 'earlier question' },
    });
    const tree = BezentAiConversationView(props);
    const form = collect(tree).find((el) => el.type === 'form')!;
    const preventDefault = vi.fn();

    (form.props.onSubmit as (e: { preventDefault: () => void }) => void)({ preventDefault });
    clickByText(tree, 'Try again');

    expect(preventDefault).toHaveBeenCalled();
    expect(props.onAsk).toHaveBeenCalledWith('Where is attendance?');
    expect(props.onRetry).toHaveBeenCalledTimes(1);
  });
});

describe('BEZENT AI conversation state', () => {
  const reply = {
    reply: 'Open Apply for leave.',
    source: 'local' as const,
    suggestedActions: [{ label: 'Apply for leave', path: '/ess/leave' }],
  };

  it('records the question, waits, then appends the answer with its actions', () => {
    let s = aiConversationReducer(initialAiConversation, { type: 'asked', question: 'leave?' });
    expect(s.pending).toBe(true);
    expect(s.messages).toEqual([{ id: 1, role: 'user', text: 'leave?' }]);

    s = aiConversationReducer(s, { type: 'answered', epoch: s.epoch, reply });
    expect(s.pending).toBe(false);
    expect(s.messages[1]).toEqual({
      id: 2,
      role: 'assistant',
      text: 'Open Apply for leave.',
      source: 'local',
      actions: reply.suggestedActions,
    });
  });

  it('keeps the failed question for a retry and clears the error when retrying', () => {
    let s = aiConversationReducer(initialAiConversation, { type: 'asked', question: 'leave?' });
    s = aiConversationReducer(s, {
      type: 'failed',
      epoch: s.epoch,
      message: 'Timeout',
      question: 'leave?',
    });
    expect(s.pending).toBe(false);
    expect(s.failure).toEqual({ message: 'Timeout', question: 'leave?' });

    s = aiConversationReducer(s, { type: 'retried' });
    expect(s.pending).toBe(true);
    expect(s.failure).toBeNull();
    expect(s.messages).toHaveLength(1);
  });

  it('drops a late answer that belongs to a conversation the user started over', () => {
    let s = aiConversationReducer(initialAiConversation, { type: 'asked', question: 'leave?' });
    const staleEpoch = s.epoch;
    s = aiConversationReducer(s, { type: 'reset' });
    s = aiConversationReducer(s, { type: 'answered', epoch: staleEpoch, reply });

    expect(s.messages).toEqual([]);
    expect(s.pending).toBe(false);
  });
});

describe('recent conversation for follow-ups', () => {
  it('keeps the last six messages, oldest first, within the length limit', () => {
    const messages: AiConversationMessage[] = Array.from({ length: 8 }, (_, i) => ({
      id: i,
      role: 'user',
      text: i === 7 ? 'x'.repeat(1500) : `q${i}`,
    }));

    const history = recentHistory(messages);

    expect(history).toHaveLength(6);
    expect(history[0]).toEqual({ role: 'user', text: 'q2' });
    expect(history[5]!.text).toHaveLength(1000);
  });

  it('never sends an answer that came from the person’s records', () => {
    const history = recentHistory([
      { id: 1, role: 'user', text: 'my leave balance' },
      { id: 2, role: 'assistant', text: 'Casual: 7 days left', source: 'records', actions: [] },
    ]);

    expect(history).toHaveLength(2);
    expect(JSON.stringify(history)).not.toContain('7 days');
  });

  it('never sends a leave request, whichever part of it is in range', () => {
    const history = recentHistory([
      { id: 1, role: 'user', text: 'fever, sick leave tomorrow' },
      {
        id: 2,
        role: 'assistant',
        text: 'Ready for 2026-12-30',
        source: 'local',
        actions: [],
        card: { type: 'leave_request', from: '2026-12-30', to: '2026-12-30' },
      },
      { id: 3, role: 'user', text: 'thanks' },
    ]);

    expect(JSON.stringify(history)).not.toMatch(/fever|2026-12-30/);
    expect(history[2]).toEqual({ role: 'user', text: 'thanks' });
  });

  it('shows the card in place of the shortcuts when the host can render it', () => {
    const messages: AiConversationMessage[] = [
      {
        id: 1,
        role: 'assistant',
        text: 'Ready',
        source: 'local',
        actions: [{ label: 'Open full form', path: '/ess/leave' }],
        card: { type: 'leave_request', from: '2026-12-30', to: '2026-12-30' },
      },
    ];
    const render = (props: object) =>
      renderToStaticMarkup(<BezentAiConversationView {...viewProps({ messages, ...props })} />);

    const withCard = render({ renderCard: () => <b>leave card</b> });
    expect(withCard).toContain('<b>leave card</b>');
    expect(withCard).not.toContain('Open full form');
    expect(render({})).toContain('Open full form');
  });

  it('sends only the role and text of a message', () => {
    expect(recentHistory(CONVERSATION)[1]).toEqual({
      role: 'assistant',
      text: 'To request time off, open Apply for leave.',
    });
  });
});

describe('BEZENT AI chat client', () => {
  beforeEach(() => {
    authorizedFetch.mockReset();
  });

  it('posts the question to /platform/ai/chat and returns the reply', async () => {
    authorizedFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ data: { reply: 'Hi', source: 'local', suggestedActions: [] } }),
    });

    const res = await sendAiChatMessage('hello');

    expect(authorizedFetch).toHaveBeenCalledWith(`${appConfig.apiBaseUrl}/platform/ai/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'hello' }),
    });
    expect(res).toEqual({ reply: 'Hi', source: 'local', suggestedActions: [] });
  });

  it('surfaces the server error message instead of faking an answer', async () => {
    authorizedFetch.mockResolvedValue({
      ok: false,
      json: async () => ({
        error: { message: 'Validation failed', details: { message: 'Message is required' } },
      }),
    });

    await expect(sendAiChatMessage('')).rejects.toThrow('Message is required');
  });
});

describe('BEZENT AI utility registration', () => {
  it('registers `ai` as the floating capability, not a regular rail item', () => {
    const ai = getUtilityCapability('ai');
    expect(ai).toMatchObject({ label: 'BEZENT AI', icon: 'sparkles', placement: 'floating' });
    expect(UTILITY_CAPABILITIES.filter((c) => c.placement === 'rail').map((c) => c.id)).toEqual([
      'calendar',
      'notes',
      'tasks',
      'approvals',
    ]);
  });

  it('passes onAI/aiActive through AppShell to the floating BEZENT AI button', () => {
    const onAI = vi.fn();
    const props: AppShellProps = {
      navItems: [],
      userInitials: 'BZ',
      isDarkTheme: false,
      railItems: [],
      onAI,
      aiActive: true,
      utilityDrawer: (
        <UtilityDrawerShell title="BEZENT AI" icon="sparkles" onClose={() => {}}>
          <BezentAiDrawerPanel onClose={() => {}} onNavigate={() => {}} sendMessage={vi.fn()} />
        </UtilityDrawerShell>
      ),
      children: <div>Workspace</div>,
    };

    let tree: ReactNode = null;
    function Harness() {
      tree = AppShell(props);
      return tree as ReactElement;
    }
    const html = renderToStaticMarkup(<Harness />);

    expect(html).toMatch(/aria-label="BEZENT AI"[^>]*aria-pressed="true"/);
    expect(html).toContain('Conversation with BEZENT AI');
    const button = collect(tree).find((el) => el.type === AiAssistantButton)!;
    expect(button.props.onClick).toBe(onAI);
    expect(button.props.active).toBe(true);
  });
});

describe('BEZENT AI drawer — companion activity', () => {
  const base = { messages: [], pending: false, failure: null };
  const failure = { message: 'Offline', question: 'Hi' };

  it('follows the real request state', () => {
    expect(companionActivity(base)).toBe('attentive');
    expect(companionActivity({ ...base, pending: true })).toBe('thinking');
    expect(companionActivity({ ...base, policyParsing: true })).toBe('thinking');
    expect(companionActivity({ ...base, failure })).toBe('error');
    expect(companionActivity({ ...base, messages: CONVERSATION })).toBe('responding');
    expect(companionActivity({ ...base, messages: CONVERSATION.slice(0, 1) })).toBe('attentive');
    expect(companionActivity({ ...base, policyProposal: {} })).toBe('responding');
    expect(companionActivity({ ...base, policyStatus: { type: 'success' } })).toBe('success');
    expect(companionActivity({ ...base, policyStatus: { type: 'error' } })).toBe('error');
  });

  it('thinks again while retrying after a failure or an earlier answer', () => {
    expect(companionActivity({ messages: CONVERSATION, pending: true, failure })).toBe('thinking');
  });
});
