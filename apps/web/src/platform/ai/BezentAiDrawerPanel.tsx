import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
  type FormEvent,
  type Ref,
} from 'react';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;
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
import { BezentIcon, type BezentIconName } from '../../design-system/icons';
import aiRobot from '../../assets/bezent-ai-robot.png';
import { UtilityDrawerHeader, UtilityIconAction } from '../utility-drawer';
import {
  AI_CHAT_MAX_MESSAGE_LENGTH,
  parseAiPolicy,
  sendAiChatMessage,
  type AiAnswerSource,
  type AiChatHistoryMessage,
  type AiChatReply,
  type PolicyParseResult,
  type PolicyTargetModule,
} from './aiAssistantApi';
import {
  aiConversationReducer,
  initialAiConversation,
  recentHistory,
  type AiConversationFailure,
  type AiConversationMessage,
} from './bezentAiConversation';
import { AiReplyContent } from './AiReplyContent';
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
   * Applies extracted policy settings to the target module; provided by the app
   * host only for people who may upload a policy. Without it, uploading is hidden.
   */
  onApplyPolicySettings?: (
    module: PolicyTargetModule,
    patch: Record<string, unknown>,
  ) => Promise<void>;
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
  onApplyPolicySettings,
}: BezentAiDrawerPanelProps) {
  const [state, dispatch] = useReducer(aiConversationReducer, initialAiConversation);
  const [input, setInput] = useState('');
  const [policyParsing, setPolicyParsing] = useState(false);
  const [policyApplying, setPolicyApplying] = useState(false);
  const [policyProposal, setPolicyProposal] = useState<PolicyParseResult | null>(null);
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
    endRef.current?.scrollIntoView?.({ block: 'end' });
  }, [
    state.messages,
    state.pending,
    state.failure,
    policyParsing,
    policyApplying,
    policyProposal,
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
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || policyParsing) return;

    setPolicyParsing(true);
    setPolicyProposal(null);
    setPolicyStatus(null);
    try {
      const isPdf = file.name.toLowerCase().endsWith('.pdf') || file.type === 'application/pdf';
      let parsed: PolicyParseResult;
      if (isPdf) {
        const buffer = await file.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        let binary = '';
        for (let i = 0; i < bytes.length; i += 8192) {
          binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
        }
        const fileBase64 = btoa(binary);
        parsed = await parseAiPolicy({
          fileBase64,
          fileName: file.name,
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
          fileName: file.name,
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

  const handleApplyPolicy = async () => {
    if (!policyProposal || !onApplyPolicySettings || policyApplying) return;
    setPolicyApplying(true);
    setPolicyStatus(null);
    try {
      const moduleList =
        policyProposal.modules && policyProposal.modules.length > 0
          ? policyProposal.modules
          : [
              {
                module: policyProposal.module,
                moduleLabel: policyProposal.moduleLabel,
                summary: policyProposal.summary,
                changes: policyProposal.changes,
              },
            ];
      let totalApplied = 0;
      for (const mod of moduleList) {
        if (mod.changes.length === 0) continue;
        const patch: Record<string, unknown> = {};
        for (const ch of mod.changes) {
          patch[ch.key] = ch.value;
        }
        await onApplyPolicySettings(mod.module, patch);
        totalApplied += mod.changes.length;
      }
      if (mounted.current) {
        setPolicyStatus({
          type: 'success',
          message:
            moduleList.length > 1
              ? `Applied ${totalApplied} setting(s) across ${moduleList.length} module(s).`
              : `Applied ${totalApplied} setting(s) to ${moduleList[0]?.moduleLabel ?? policyProposal.moduleLabel}.`,
        });
        setPolicyProposal(null);
      }
    } catch (err) {
      if (mounted.current) {
        setPolicyStatus({
          type: 'error',
          message: err instanceof Error ? err.message : 'Failed to apply settings.',
        });
      }
    } finally {
      if (mounted.current) setPolicyApplying(false);
    }
  };

  return (
    <BezentAiConversationView
      messages={state.messages}
      pending={state.pending}
      failure={state.failure}
      input={input}
      policyParsing={policyParsing}
      policyApplying={policyApplying}
      policyProposal={policyProposal}
      policyStatus={policyStatus}
      canApplyPolicy={Boolean(onApplyPolicySettings)}
      copiedMessageId={copiedMessageId}
      fileInputRef={fileInputRef}
      drawerRef={drawerRef}
      heroBadgeRef={heroBadgeRef}
      onPolicyFileChange={handlePolicyFileChange}
      onCopyMessage={handleCopyMessage}
      onApplyPolicy={handleApplyPolicy}
      onDismissPolicy={() => setPolicyProposal(null)}
      onInputChange={setInput}
      onAsk={ask}
      onRetry={retry}
      onStartOver={startOver}
      onClose={handleRequestClose}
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
  policyParsing?: boolean;
  policyApplying?: boolean;
  policyProposal?: PolicyParseResult | null;
  policyStatus?: { type: 'success' | 'error'; message: string } | null;
  canApplyPolicy?: boolean;
  copiedMessageId?: number | null;
  fileInputRef?: Ref<HTMLInputElement>;
  drawerRef?: Ref<HTMLDivElement>;
  heroBadgeRef?: Ref<HTMLDivElement>;
  onPolicyFileChange?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onCopyMessage?: (message: AiConversationMessage) => void;
  onApplyPolicy?: () => void;
  onDismissPolicy?: () => void;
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
  policyParsing,
  policyApplying,
  policyProposal,
  policyStatus,
  canApplyPolicy,
  copiedMessageId,
  fileInputRef,
  drawerRef,
  heroBadgeRef,
  onPolicyFileChange,
  onCopyMessage,
  onApplyPolicy,
  onDismissPolicy,
  onInputChange,
  onAsk,
  onRetry,
  onStartOver,
  onClose,
  onNavigate,
  endRef,
}: BezentAiConversationViewProps) {
  const isEmpty = messages.length === 0;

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
        imageSrc={aiRobot}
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
                  <img src={aiRobot} alt="" draggable={false} />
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
                {canApplyPolicy && (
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
                      <img src={aiRobot} alt="" draggable={false} />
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

                {message.actions.length > 0 && (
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

          {policyProposal &&
            (() => {
              const modules =
                policyProposal.modules && policyProposal.modules.length > 0
                  ? policyProposal.modules
                  : policyProposal.changes.length > 0
                    ? [
                        {
                          module: policyProposal.module,
                          moduleLabel: policyProposal.moduleLabel,
                          summary: policyProposal.summary,
                          changes: policyProposal.changes,
                        },
                      ]
                    : [];
              const totalChanges = modules.reduce((acc, m) => acc + m.changes.length, 0);
              return (
                <Card padding="sm" variant="tint-blue" aria-label="Proposed policy settings">
                  <Stack gap="sm">
                    <Inline justify="between" align="center" gap="xs">
                      <strong>
                        {modules.length > 1
                          ? `HR Policy (${modules.length} Modules)`
                          : policyProposal.moduleLabel}
                      </strong>
                      <Badge
                        size="sm"
                        variant={policyProposal.source === 'gemini' ? 'info' : 'neutral'}
                      >
                        {policyProposal.source === 'gemini' ? 'Gemini' : 'Local'}
                      </Badge>
                    </Inline>
                    <p className="bezent-ai-drawer__text">{policyProposal.summary}</p>
                    {modules.map((mod) => (
                      <Stack key={mod.module} gap="xs">
                        {modules.length > 1 && (
                          <span className="bezent-ai-drawer__eyebrow">{mod.moduleLabel}</span>
                        )}
                        {mod.changes.map((ch) => (
                          <Inline
                            key={`${mod.module}-${ch.key}`}
                            justify="between"
                            align="center"
                            gap="xs"
                          >
                            <span className="bezent-ai-drawer__text">{ch.label}</span>
                            <Badge size="sm" variant="success">
                              {String(ch.value)}
                            </Badge>
                          </Inline>
                        ))}
                      </Stack>
                    ))}
                    <Inline gap="xs" justify="end">
                      <Button type="button" size="sm" variant="ghost" onClick={onDismissPolicy}>
                        Dismiss
                      </Button>
                      {canApplyPolicy && totalChanges > 0 && (
                        <Button
                          type="button"
                          size="sm"
                          variant="primary"
                          disabled={policyApplying}
                          onClick={onApplyPolicy}
                        >
                          {policyApplying
                            ? 'Applying…'
                            : modules.length > 1
                              ? `Apply All (${totalChanges})`
                              : 'Apply Settings'}
                        </Button>
                      )}
                    </Inline>
                  </Stack>
                </Card>
              );
            })()}

          <div ref={endRef} />
        </Stack>
      </div>

      <form className="bezent-ai-drawer__composer" onSubmit={handleSubmit}>
        {canApplyPolicy && (
          <input
            ref={fileInputRef}
            type="file"
            accept=".txt,.md,.csv,.json,.pdf,.doc,.docx"
            onChange={onPolicyFileChange}
            hidden
            aria-label="Upload policy file"
          />
        )}
        {canApplyPolicy && (
          <UtilityIconAction
            icon="add"
            label="Upload policy to configure settings"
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
