import {
  useCallback,
  useEffect,
  useReducer,
  useRef,
  useState,
  type FormEvent,
  type Ref,
} from 'react';
import {
  Alert,
  Badge,
  Button,
  Card,
  Inline,
  Input,
  Spinner,
  Stack,
} from '../../design-system/components';
import { BezentIcon } from '../../design-system/icons';
import { UtilityDrawerHeader, UtilityIconAction } from '../utility-drawer';
import {
  AI_CHAT_MAX_MESSAGE_LENGTH,
  sendAiChatMessage,
  type AiAnswerSource,
  type AiChatReply,
} from './aiAssistantApi';
import {
  aiConversationReducer,
  initialAiConversation,
  type AiConversationFailure,
  type AiConversationMessage,
} from './bezentAiConversation';
import './BezentAiDrawerPanel.css';

export const BEZENT_AI_QUICK_PROMPTS = [
  'What can I do here?',
  'How do I import employees?',
  'How do I apply for leave?',
  'Fix a missing attendance punch',
  'Is AI enabled for my company?',
] as const;

const SOURCE_LABEL: Record<AiAnswerSource, string> = {
  local: 'Answered by BEZENT',
  gemini: 'Answered with Gemini',
};

export interface BezentAiDrawerPanelProps {
  onClose: () => void;
  /** Opens a suggested destination; the host owns routing. */
  onNavigate: (path: string) => void;
  /** The chat transport; defaults to `POST /platform/ai/chat`. */
  sendMessage?: (message: string) => Promise<AiChatReply>;
}

/**
 * BEZENT AI Assistant drawer content (rendered inside UtilityDrawerShell).
 * Domain-neutral: it shows the server's answers and only the navigation
 * shortcuts the server scoped to the caller's permissions. The conversation
 * lives in memory while the drawer stays open.
 */
export function BezentAiDrawerPanel({
  onClose,
  onNavigate,
  sendMessage = sendAiChatMessage,
}: BezentAiDrawerPanelProps) {
  const [state, dispatch] = useReducer(aiConversationReducer, initialAiConversation);
  const [input, setInput] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: 'end' });
  }, [state.messages, state.pending, state.failure]);

  const request = useCallback(
    async (question: string, epoch: number) => {
      try {
        const reply = await sendMessage(question);
        if (mounted.current) dispatch({ type: 'answered', epoch, reply });
      } catch (err) {
        if (!mounted.current) return;
        dispatch({
          type: 'failed',
          epoch,
          question,
          message: err instanceof Error ? err.message : 'BEZENT AI could not answer.',
        });
      }
    },
    [sendMessage],
  );

  const ask = (text: string) => {
    const question = text.trim().slice(0, AI_CHAT_MAX_MESSAGE_LENGTH);
    if (!question || state.pending) return;
    dispatch({ type: 'asked', question });
    setInput('');
    void request(question, state.epoch);
  };

  const retry = () => {
    if (!state.failure || state.pending) return;
    dispatch({ type: 'retried' });
    void request(state.failure.question, state.epoch);
  };

  const startOver = () => {
    dispatch({ type: 'reset' });
    setInput('');
  };

  return (
    <BezentAiConversationView
      messages={state.messages}
      pending={state.pending}
      failure={state.failure}
      input={input}
      onInputChange={setInput}
      onAsk={ask}
      onRetry={retry}
      onStartOver={startOver}
      onClose={onClose}
      onNavigate={onNavigate}
      endRef={endRef}
    />
  );
}

export interface BezentAiConversationViewProps {
  messages: AiConversationMessage[];
  pending: boolean;
  failure: AiConversationFailure | null;
  input: string;
  onInputChange: (value: string) => void;
  onAsk: (question: string) => void;
  onRetry: () => void;
  onStartOver: () => void;
  onClose: () => void;
  onNavigate: (path: string) => void;
  endRef?: Ref<HTMLDivElement>;
}

/** Presentational, hook-free view of the conversation. */
export function BezentAiConversationView({
  messages,
  pending,
  failure,
  input,
  onInputChange,
  onAsk,
  onRetry,
  onStartOver,
  onClose,
  onNavigate,
  endRef,
}: BezentAiConversationViewProps) {
  const isEmpty = messages.length === 0;

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    onAsk(input);
  };

  return (
    <div className="bezent-ai-drawer">
      <UtilityDrawerHeader
        title="BEZENT AI"
        description="Ask where things are and how to get work done"
        icon="sparkles"
        onClose={onClose}
        actions={
          isEmpty ? undefined : (
            <UtilityIconAction icon="reset" label="New conversation" onClick={onStartOver} />
          )
        }
      />

      <div
        className="bezent-ai-drawer__body"
        role="log"
        aria-live="polite"
        aria-label="Conversation with BEZENT AI"
      >
        <Stack gap="md">
          {isEmpty && (
            <>
              <Card variant="tint-blue" padding="md">
                <Stack gap="xs">
                  <Inline gap="xs" align="center">
                    <BezentIcon name="sparkles" size={18} color="currentColor" />
                    <strong>Hi, I’m BEZENT AI</strong>
                  </Inline>
                  <p className="bezent-ai-drawer__text">
                    I can point you to the right place for employee import, leave, attendance and AI
                    settings. I only suggest pages your role can open, and I never look up employee
                    records.
                  </p>
                </Stack>
              </Card>
              <Stack gap="xs">
                <span className="bezent-ai-drawer__eyebrow">Try asking</span>
                <Inline gap="xs" wrap aria-label="Suggested questions">
                  {BEZENT_AI_QUICK_PROMPTS.map((prompt) => (
                    <Button
                      key={prompt}
                      type="button"
                      size="sm"
                      shape="pill"
                      variant="outline"
                      disabled={pending}
                      onClick={() => onAsk(prompt)}
                    >
                      {prompt}
                    </Button>
                  ))}
                </Inline>
              </Stack>
            </>
          )}

          {messages.map((message) =>
            message.role === 'user' ? (
              <Inline key={message.id} justify="end">
                <Card
                  variant="tint-blue"
                  padding="sm"
                  className="bezent-ai-drawer__bubble"
                  aria-label="You asked"
                >
                  <p className="bezent-ai-drawer__text">{message.text}</p>
                </Card>
              </Inline>
            ) : (
              <Card
                key={message.id}
                padding="sm"
                className="bezent-ai-drawer__bubble"
                aria-label="BEZENT AI replied"
              >
                <Stack gap="sm">
                  <p className="bezent-ai-drawer__text">{message.text}</p>
                  {message.actions.length > 0 && (
                    <Inline gap="xs" wrap aria-label="Suggested pages">
                      {message.actions.map((action) => (
                        <Button
                          key={action.path}
                          type="button"
                          size="sm"
                          variant="secondary"
                          rightIcon={
                            <BezentIcon name="arrowRight" size={14} color="currentColor" />
                          }
                          onClick={() => onNavigate(action.path)}
                        >
                          {action.label}
                        </Button>
                      ))}
                    </Inline>
                  )}
                  <Inline>
                    <Badge size="sm" variant={message.source === 'gemini' ? 'info' : 'neutral'}>
                      {SOURCE_LABEL[message.source]}
                    </Badge>
                  </Inline>
                </Stack>
              </Card>
            ),
          )}

          {pending && (
            <Inline gap="sm" align="center">
              <Spinner size="sm" label="BEZENT AI is thinking…" />
              <span className="bezent-ai-drawer__muted">Thinking…</span>
            </Inline>
          )}

          {failure && (
            <Alert variant="error" title="BEZENT AI could not answer">
              <Stack gap="xs">
                <span>{failure.message}</span>
                <Inline>
                  <Button type="button" size="sm" variant="outline" onClick={onRetry}>
                    Try again
                  </Button>
                </Inline>
              </Stack>
            </Alert>
          )}
          <div ref={endRef} />
        </Stack>
      </div>

      <form className="bezent-ai-drawer__composer" onSubmit={handleSubmit}>
        <Input
          aria-label="Ask BEZENT AI"
          placeholder="Ask about navigation, import, leave…"
          value={input}
          maxLength={AI_CHAT_MAX_MESSAGE_LENGTH}
          onChange={(e) => onInputChange(e.target.value)}
        />
        <Button
          type="submit"
          variant="primary"
          disabled={pending || !input.trim()}
          leftIcon={<BezentIcon name="send" size={16} color="currentColor" />}
        >
          Send
        </Button>
      </form>
      <p className="bezent-ai-drawer__footnote">
        Answers are limited to what your role can access. BEZENT AI never sees employee records,
        salaries or bank details.
      </p>
    </div>
  );
}
