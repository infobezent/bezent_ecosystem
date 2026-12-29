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
  const fileInputRef = useRef<HTMLInputElement>(null);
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

  const startOver = () => {
    setPolicyProposal(null);
    setPolicyStatus(null);
    dispatch({ type: 'reset' });
    setInput('');
  };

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
      fileInputRef={fileInputRef}
      onPolicyFileChange={handlePolicyFileChange}
      onApplyPolicy={handleApplyPolicy}
      onDismissPolicy={() => setPolicyProposal(null)}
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
  policyParsing?: boolean;
  policyApplying?: boolean;
  policyProposal?: PolicyParseResult | null;
  policyStatus?: { type: 'success' | 'error'; message: string } | null;
  canApplyPolicy?: boolean;
  fileInputRef?: Ref<HTMLInputElement>;
  onPolicyFileChange?: (e: React.ChangeEvent<HTMLInputElement>) => void;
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
  fileInputRef,
  onPolicyFileChange,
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
    <div className="bezent-ai-drawer">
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
                <div className="bezent-ai-drawer__hero-badge" aria-hidden="true">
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
                <p className="bezent-ai-drawer__text">{message.text}</p>
              </div>
            ) : (
              <div
                key={message.id}
                className="bezent-ai-drawer__bubble bezent-ai-drawer__bubble--assistant"
                role="group"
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
              </div>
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
        Role-scoped help · BEZENT AI never sees employee records.
      </p>
    </div>
  );
}
