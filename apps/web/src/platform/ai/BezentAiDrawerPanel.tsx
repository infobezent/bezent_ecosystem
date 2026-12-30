import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
  type Ref,
} from 'react';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;
import {
  AiCompanion,
  Alert,
  Badge,
  Button,
  Inline,
  Input,
  Spinner,
  Stack,
} from '../../design-system/components';
import { BezentIcon, type BezentIconName } from '../../design-system/icons';
import { UtilityDrawerHeader, UtilityIconAction } from '../utility-drawer';
import {
  AI_CHAT_MAX_MESSAGE_LENGTH,
  buildSetupPlan,
  getLastSetupPlan,
  parseAiPolicy,
  sendAiChatMessage,
  type AiAnswerSource,
  type AiChatHistoryMessage,
  type AiChatReply,
  type AiLeaveRequestCard,
  type PolicyParseResult,
  type SetupPlan,
} from './aiAssistantApi';
import {
  aiConversationReducer,
  companionActivity,
  initialAiConversation,
  recentHistory,
  type AiConversationFailure,
  type AiConversationMessage,
} from './bezentAiConversation';
import { AiReplyContent } from './AiReplyContent';
import { SetupPlanCard } from './SetupPlanCard';
import { AI_SETUP_MAX_FILES, toBase64, toPlanFile } from './policyFiles';
import { PolicyProposalCard, type PolicySettingsHost } from './PolicyProposalCard';
import './BezentAiDrawerPanel.css';

export const BEZENT_AI_QUICK_PROMPTS = [
  'How do I import employees?',
  'How do I apply for leave?',
  'Fix a missing attendance punch',
] as const;

const QUICK_PROMPT_ICONS: Record<(typeof BEZENT_AI_QUICK_PROMPTS)[number], BezentIconName> = {
  'How do I import employees?': 'people',
  'How do I apply for leave?': 'leave',
  'Fix a missing attendance punch': 'attendance',
};

const SOURCE_LABEL: Record<AiAnswerSource, string> = {
  local: 'Answered by BEZENT',
  gemini: 'Answered with Gemini',
  records: 'From your BEZENT records',
};

export interface BezentAiDrawerPanelProps {
  onClose: () => void;
  /** Opens a suggested destination; the host owns routing. */
  onNavigate: (path: string) => void;
  /** The chat transport; defaults to `POST /platform/ai/chat`. */
  sendMessage?: (message: string, history: readonly AiChatHistoryMessage[]) => Promise<AiChatReply>;
  /**
   * Reads and saves settings found in a policy; provided by the app host only for
   * people who may upload a policy. Without it, uploading is hidden.
   */
  policySettings?: PolicySettingsHost;
  /**
   * Renders a card the server attached to an answer; the host owns the application
   * component. The card brings its own links, so the answer's shortcuts are not repeated.
   */
  renderCard?: (card: AiLeaveRequestCard, onNavigate: (path: string) => void) => ReactNode;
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
  policySettings,
  renderCard,
}: BezentAiDrawerPanelProps) {
  const [state, dispatch] = useReducer(aiConversationReducer, initialAiConversation);
  const [input, setInput] = useState('');
  const [policyParsing, setPolicyParsing] = useState(false);
  const [policyProposal, setPolicyProposal] = useState<PolicyParseResult | null>(null);
  const planRef = useRef<HTMLDivElement | null>(null);
  const [setupPlan, setSetupPlan] = useState<SetupPlan | null>(null);
  const [policyStatus, setPolicyStatus] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [copiedMessageId, setCopiedMessageId] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);
  const heroBadgeRef = useRef<HTMLDivElement>(null);
  const copyTimerRef = useRef<number | null>(null);
  const exitAnimationRef = useRef<Animation | null>(null);
  const closingRef = useRef(false);
  const mounted = useRef(true);

  useIsomorphicLayoutEffect(() => {
    const drawer = drawerRef.current;
    const badge = heroBadgeRef.current;
    if (!drawer || !badge || typeof badge.animate !== 'function') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

    const trigger = document.querySelector<HTMLElement>('.ai-assistant-button');
    if (!trigger) return;

    const origin = trigger.getBoundingClientRect();
    const target = badge.getBoundingClientRect();
    if (origin.width === 0 || target.width === 0) return;

    const dx = origin.left + origin.width / 2 - (target.left + target.width / 2);
    const dy = origin.top + origin.height / 2 - (target.top + target.height / 2);
    const scale = origin.width / target.width;

    drawer.classList.add('bezent-ai-drawer--entering');
    const animation = badge.animate(
      [
        { transform: `translate3d(${dx}px, ${dy}px, 0) scale(${scale})` },
        { transform: 'translate3d(0, 0, 0) scale(1)' },
      ],
      {
        duration: 420,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        fill: 'backwards',
      },
    );

    const finish = () => {
      drawer.classList.remove('bezent-ai-drawer--entering');
    };
    animation.onfinish = finish;
    animation.oncancel = finish;

    return () => {
      animation.cancel();
      finish();
    };
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      exitAnimationRef.current?.cancel();
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    // A plan is long and read from the top; everything else is read from its end.
    if (setupPlan && planRef.current) planRef.current.scrollIntoView?.({ block: 'start' });
    else endRef.current?.scrollIntoView?.({ block: 'end' });
  }, [
    state.messages,
    state.pending,
    state.failure,
    policyParsing,
    policyProposal,
    setupPlan,
    policyStatus,
  ]);

  const request = useCallback(
    async (question: string, epoch: number, history: AiChatHistoryMessage[]) => {
      try {
        const reply = await sendMessage(question, history);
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
    void request(question, state.epoch, recentHistory(state.messages));
  };

  const retry = () => {
    if (!state.failure || state.pending) return;
    dispatch({ type: 'retried' });
    // The failed question is already the last message; it is not its own history.
    void request(state.failure.question, state.epoch, recentHistory(state.messages.slice(0, -1)));
  };

  const handleRequestClose = useCallback(() => {
    if (closingRef.current) return;

    const drawer = drawerRef.current;
    const heroBadge = heroBadgeRef.current;
    const headerImage = drawer?.querySelector<HTMLElement>('.ud-header__image') ?? null;
    const flyingEl = heroBadge ?? headerImage;
    const targetButton = document.querySelector<HTMLElement>('.ai-assistant-button');

    if (
      !drawer ||
      !flyingEl ||
      !targetButton ||
      typeof flyingEl.animate !== 'function' ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      onClose();
      return;
    }

    const origin = flyingEl.getBoundingClientRect();
    const target = targetButton.getBoundingClientRect();
    if (origin.width === 0 || target.width === 0) {
      onClose();
      return;
    }

    closingRef.current = true;
    const dx = target.left + target.width / 2 - (origin.left + origin.width / 2);
    const dy = target.top + target.height / 2 - (origin.top + origin.height / 2);
    const scale = target.width / origin.width;

    drawer.classList.remove('bezent-ai-drawer--entering');
    drawer.classList.add(
      heroBadge ? 'bezent-ai-drawer--leaving' : 'bezent-ai-drawer--leaving-chat',
    );

    const animation = flyingEl.animate(
      [
        { transform: 'translate3d(0, 0, 0) scale(1)' },
        { transform: `translate3d(${dx}px, ${dy}px, 0) scale(${scale})` },
      ],
      {
        duration: 360,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        fill: 'both',
      },
    );
    exitAnimationRef.current = animation;

    const complete = () => {
      if (!mounted.current) return;
      onClose();
    };
    animation.onfinish = complete;
    animation.oncancel = complete;
  }, [onClose]);
  const startOver = () => {
    if (closingRef.current) return;
    setPolicyProposal(null);
    setSetupPlan(null);
    setPolicyStatus(null);
    setCopiedMessageId(null);
    dispatch({ type: 'reset' });
    setInput('');
  };

  const handleCopyMessage = useCallback((message: AiConversationMessage) => {
    if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) return;
    void navigator.clipboard.writeText(message.text).then(
      () => {
        if (!mounted.current) return;
        setCopiedMessageId(message.id);
        if (copyTimerRef.current !== null) {
          window.clearTimeout(copyTimerRef.current);
        }
        copyTimerRef.current = window.setTimeout(() => {
          if (mounted.current) setCopiedMessageId(null);
        }, 1800);
      },
      () => {},
    );
  }, []);

  const handlePolicyFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])];
    e.target.value = '';
    const file = files[0];
    if (!file || policyParsing) return;

    setPolicyParsing(true);
    setPolicyProposal(null);
    setSetupPlan(null);
    setPolicyStatus(null);
    try {
      if (files.length > 1) {
        if (files.length > AI_SETUP_MAX_FILES) {
          throw new Error(`Attach at most ${AI_SETUP_MAX_FILES} files at a time.`);
        }
        const plan = await buildSetupPlan(await Promise.all(files.map(toPlanFile)));
        if (mounted.current) setSetupPlan(plan);
        return;
      }
      const isPdf = file.name.toLowerCase().endsWith('.pdf') || file.type === 'application/pdf';
      let parsed: PolicyParseResult;
      if (isPdf) {
        const fileBase64 = await toBase64(file);
        parsed = await parseAiPolicy({
          fileBase64,
        });
      } else {
        const rawText = await file.text();
        const cleaned = rawText
          .replace(/[^\x20-\x7E\r\n\t]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 180000);
        if (!cleaned) {
          throw new Error(
            'Could not read readable text from this file. Try a .txt, .md, or .pdf policy file.',
          );
        }
        parsed = await parseAiPolicy({
          policyText: cleaned,
        });
      }
      if (mounted.current) {
        setPolicyProposal(parsed);
      }
    } catch (err) {
      if (mounted.current) {
        setPolicyStatus({
          type: 'error',
          message: err instanceof Error ? err.message : 'Failed to parse policy file.',
        });
      }
    } finally {
      if (mounted.current) setPolicyParsing(false);
    }
  };

  /** The plan approved last, to see what it saved or to undo it. */
  const handleOpenLastPlan = async () => {
    if (policyParsing) return;
    setPolicyParsing(true);
    setPolicyStatus(null);
    try {
      const plan = await getLastSetupPlan();
      if (!mounted.current) return;
      setSetupPlan(plan);
      if (!plan) {
        setPolicyStatus({
          type: 'error',
          message: 'You have not approved a settings plan yet. Upload your policies to make one.',
        });
      }
    } catch (err) {
      if (mounted.current) {
        setPolicyStatus({
          type: 'error',
          message: err instanceof Error ? err.message : 'The plan could not be opened.',
        });
      }
    } finally {
      if (mounted.current) setPolicyParsing(false);
    }
  };

  const handlePolicySaved = (message: string) => {
    setPolicyProposal(null);
    setPolicyStatus({ type: 'success', message });
  };

  return (
    <BezentAiConversationView
      messages={state.messages}
      pending={state.pending}
      failure={state.failure}
      input={input}
      policyParsing={policyParsing}
      policyProposal={policyProposal}
      setupPlan={setupPlan}
      policyStatus={policyStatus}
      policySettings={policySettings}
      copiedMessageId={copiedMessageId}
      fileInputRef={fileInputRef}
      drawerRef={drawerRef}
      heroBadgeRef={heroBadgeRef}
      onPolicyFileChange={handlePolicyFileChange}
      onOpenLastPlan={() => void handleOpenLastPlan()}
      onCopyMessage={handleCopyMessage}
      onPolicySaved={handlePolicySaved}
      onDismissPolicy={() => setPolicyProposal(null)}
      onDismissPlan={() => setSetupPlan(null)}
      onInputChange={setInput}
      onAsk={ask}
      onRetry={retry}
      onStartOver={startOver}
      onClose={handleRequestClose}
      onNavigate={onNavigate}
      renderCard={renderCard}
      endRef={endRef}
      planRef={planRef}
    />
  );
}

export interface BezentAiConversationViewProps {
  messages: AiConversationMessage[];
  pending: boolean;
  failure: AiConversationFailure | null;
  input: string;
  policyParsing?: boolean;
  policyProposal?: PolicyParseResult | null;
  setupPlan?: SetupPlan | null;
  policyStatus?: { type: 'success' | 'error'; message: string } | null;
  policySettings?: PolicySettingsHost;
  copiedMessageId?: number | null;
  fileInputRef?: Ref<HTMLInputElement>;
  drawerRef?: Ref<HTMLDivElement>;
  heroBadgeRef?: Ref<HTMLDivElement>;
  onPolicyFileChange?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onOpenLastPlan?: () => void;
  onCopyMessage?: (message: AiConversationMessage) => void;
  onPolicySaved?: (message: string) => void;
  onDismissPolicy?: () => void;
  onDismissPlan?: () => void;
  onInputChange: (value: string) => void;
  onAsk: (question: string) => void;
  onRetry: () => void;
  onStartOver: () => void;
  onClose: () => void;
  onNavigate: (path: string) => void;
  renderCard?: (card: AiLeaveRequestCard, onNavigate: (path: string) => void) => ReactNode;
  endRef?: Ref<HTMLDivElement>;
  planRef?: Ref<HTMLDivElement>;
}

/** Presentational, hook-free view of the conversation. */
export function BezentAiConversationView({
  messages,
  pending,
  failure,
  input,
  policyParsing,
  policyProposal,
  setupPlan,
  policyStatus,
  policySettings,
  copiedMessageId,
  fileInputRef,
  drawerRef,
  heroBadgeRef,
  onPolicyFileChange,
  onOpenLastPlan,
  onCopyMessage,
  onPolicySaved,
  onDismissPolicy,
  onDismissPlan,
  onInputChange,
  onAsk,
  onRetry,
  onStartOver,
  onClose,
  onNavigate,
  renderCard,
  endRef,
  planRef,
}: BezentAiConversationViewProps) {
  const isEmpty = messages.length === 0;
  const activity = companionActivity({
    messages,
    pending,
    failure,
    policyParsing,
    policyProposal,
    policyStatus,
  });

  const openPolicyPicker = () => {
    (fileInputRef as { current: HTMLInputElement | null } | undefined)?.current?.click();
  };

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    onAsk(input);
  };

  return (
    <div ref={drawerRef} className="bezent-ai-drawer">
      <UtilityDrawerHeader
        title="BEZENT AI"
        // One companion is alive at a time: the hero's until the conversation starts.
        image={<AiCompanion activity={activity} live={!isEmpty} playful={false} />}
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
        <Stack gap="md" className="bezent-ai-drawer__content">
          {isEmpty && (
            <div className="bezent-ai-drawer__empty">
              <div className="bezent-ai-drawer__hero">
                <div ref={heroBadgeRef} className="bezent-ai-drawer__hero-badge" aria-hidden="true">
                  <AiCompanion activity={activity} />
                </div>
                <h3 className="bezent-ai-drawer__hero-title">Hi, I’m BEZENT AI</h3>
                <p className="bezent-ai-drawer__hero-text">
                  Ask how to do something, or let me take you to the right page.
                </p>
              </div>
              <div
                className="bezent-ai-drawer__suggestions"
                role="group"
                aria-label="Suggested questions"
              >
                {BEZENT_AI_QUICK_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    className="bezent-ai-drawer__suggestion"
                    disabled={pending}
                    onClick={() => onAsk(prompt)}
                  >
                    <span className="bezent-ai-drawer__suggestion-icon" aria-hidden="true">
                      <BezentIcon
                        name={QUICK_PROMPT_ICONS[prompt]}
                        size={18}
                        color="currentColor"
                      />
                    </span>
                    <span className="bezent-ai-drawer__suggestion-label">{prompt}</span>
                    <BezentIcon name="chevronRight" size={16} color="currentColor" />
                  </button>
                ))}
                {policySettings && (
                  <button
                    type="button"
                    className="bezent-ai-drawer__suggestion bezent-ai-drawer__suggestion--policy"
                    disabled={policyParsing}
                    onClick={openPolicyPicker}
                  >
                    <span className="bezent-ai-drawer__suggestion-icon" aria-hidden="true">
                      <BezentIcon name="upload" size={18} color="currentColor" />
                    </span>
                    <span className="bezent-ai-drawer__suggestion-label">
                      Upload a policy
                      <span className="bezent-ai-drawer__suggestion-hint">
                        Get suggested settings to review
                      </span>
                    </span>
                    <BezentIcon name="chevronRight" size={16} color="currentColor" />
                  </button>
                )}
                {policySettings && onOpenLastPlan && (
                  <button
                    type="button"
                    className="bezent-ai-drawer__suggestion bezent-ai-drawer__suggestion--policy"
                    disabled={policyParsing}
                    onClick={onOpenLastPlan}
                  >
                    <span className="bezent-ai-drawer__suggestion-icon" aria-hidden="true">
                      <BezentIcon name="history" size={18} color="currentColor" />
                    </span>
                    <span className="bezent-ai-drawer__suggestion-label">
                      My last settings plan
                      <span className="bezent-ai-drawer__suggestion-hint">
                        See what was saved, or undo it
                      </span>
                    </span>
                    <BezentIcon name="chevronRight" size={16} color="currentColor" />
                  </button>
                )}
              </div>
            </div>
          )}

          {messages.map((message) =>
            message.role === 'user' ? (
              <div
                key={message.id}
                className="bezent-ai-drawer__bubble bezent-ai-drawer__bubble--user"
                role="group"
                aria-label="You asked"
              >
                <p className="bezent-ai-drawer__user-text">{message.text}</p>
              </div>
            ) : (
              <article
                key={message.id}
                className={`bezent-ai-drawer__reply ${
                  message.source === 'gemini' ? 'bezent-ai-drawer__reply--gemini' : ''
                }`.trim()}
                aria-label="BEZENT AI replied"
              >
                <div className="bezent-ai-drawer__reply-header">
                  <div className="bezent-ai-drawer__reply-identity">
                    <span className="bezent-ai-drawer__reply-avatar" aria-hidden="true">
                      <AiCompanion live={false} />
                    </span>
                    <span className="bezent-ai-drawer__reply-author">BEZENT AI</span>
                    <Badge size="sm" variant={message.source === 'gemini' ? 'info' : 'neutral'}>
                      {SOURCE_LABEL[message.source]}
                    </Badge>
                  </div>
                  {onCopyMessage && (
                    <button
                      type="button"
                      className="bezent-ai-drawer__copy-btn"
                      aria-label={copiedMessageId === message.id ? 'Copied reply' : 'Copy reply'}
                      title={copiedMessageId === message.id ? 'Copied' : 'Copy reply'}
                      onClick={() => onCopyMessage(message)}
                    >
                      <BezentIcon
                        name={copiedMessageId === message.id ? 'check' : 'copy'}
                        size={14}
                        color="currentColor"
                      />
                    </button>
                  )}
                </div>

                <AiReplyContent text={message.text} />
                {message.card && renderCard?.(message.card, onNavigate)}

                {message.actions.length > 0 && !(message.card && renderCard) && (
                  <div className="bezent-ai-drawer__reply-actions">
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
                  </div>
                )}
              </article>
            ),
          )}

          {pending && (
            <div className="bezent-ai-drawer__thinking" role="status">
              <div className="bezent-ai-drawer__thinking-head">
                <span className="bezent-ai-drawer__thinking-spark" aria-hidden="true">
                  <BezentIcon name="sparkles" size={15} color="currentColor" />
                </span>
                <Spinner size="sm" label="BEZENT AI is thinking…" />
                <span className="bezent-ai-drawer__muted">Thinking…</span>
              </div>
              <div className="bezent-ai-drawer__thinking-bars" aria-hidden="true">
                <span className="bezent-ai-drawer__thinking-bar bezent-ai-drawer__thinking-bar--lg" />
                <span className="bezent-ai-drawer__thinking-bar bezent-ai-drawer__thinking-bar--md" />
              </div>
            </div>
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
          {policyParsing && (
            <Inline gap="sm" align="center">
              <Spinner size="sm" label="Reading policy…" />
              <span className="bezent-ai-drawer__muted">Extracting settings from policy…</span>
            </Inline>
          )}

          {policyStatus && (
            <Alert variant={policyStatus.type === 'success' ? 'success' : 'error'}>
              {policyStatus.message}
            </Alert>
          )}

          {policyProposal && policySettings && (
            <PolicyProposalCard
              proposal={policyProposal}
              settings={policySettings}
              onNavigate={onNavigate}
              onSaved={(message) => onPolicySaved?.(message)}
              onDismiss={() => onDismissPolicy?.()}
            />
          )}

          {setupPlan && (
            <div ref={planRef}>
              <SetupPlanCard
                key={setupPlan.id}
                plan={setupPlan}
                onNavigate={onNavigate}
                onDismiss={() => onDismissPlan?.()}
              />
            </div>
          )}

          <div ref={endRef} />
        </Stack>
      </div>

      <form className="bezent-ai-drawer__composer" onSubmit={handleSubmit}>
        {policySettings && (
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".txt,.md,.csv,.json,.pdf,.doc,.docx"
            onChange={onPolicyFileChange}
            hidden
            aria-label="Upload policy files"
          />
        )}
        {policySettings && (
          <UtilityIconAction
            icon="add"
            label="Upload policies to plan settings"
            onClick={openPolicyPicker}
          />
        )}
        <Input
          aria-label="Ask BEZENT AI"
          placeholder="Ask BEZENT AI…"
          value={input}
          maxLength={AI_CHAT_MAX_MESSAGE_LENGTH}
          onChange={(e) => onInputChange(e.target.value)}
        />
        <Button
          type="submit"
          variant="primary"
          size="sm"
          aria-label="Send"
          title="Send"
          className="bezent-ai-drawer__send"
          disabled={pending || !input.trim()}
          leftIcon={<BezentIcon name="send" size={18} color="currentColor" />}
        />
      </form>
      <p className="bezent-ai-drawer__footnote">
        Role-scoped help · Employee records are never sent to Gemini.
      </p>
    </div>
  );
}
