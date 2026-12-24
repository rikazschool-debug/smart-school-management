import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BadgeCheck, Bot, Check, Plus, ReceiptText, ShieldCheck, X } from "lucide-react";
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import {
  PromptInput,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTools,
} from "@/components/ai-elements/prompt-input";
import { Shimmer } from "@/components/ai-elements/shimmer";
import { Tool, ToolContent, ToolHeader, ToolOutput } from "@/components/ai-elements/tool";
import { Button } from "@/components/ui/button";
import { tl, useLang } from "@/i18n";
import { askSanad, executeSanadCollection } from "@/lib/sanad.functions";
import type {
  SanadCollectionPreview,
  SanadMessage,
  SanadActionPreview,
  SanadReply,
  SanadToolView,
} from "@/lib/sanad-contract";
import { SanadPlacementCard } from "./sanad-placement-card";
import { SanadAcademicCard } from "./sanad-academic-card";
import { useWorkspaceYear } from "@/lib/workspace-year";
import { sanadRequestError } from "@/lib/sanad-request-error";

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  text: string;
  tools: SanadToolView[];
  action: SanadActionPreview | null;
};
type Execution = {
  status: string;
  message: string;
  receiptNumber?: string | null;
  replayed?: boolean;
};
const money = (value: number) => value.toFixed(2);
const SUGGEST: Record<string, string[]> = {
  default: ["ابحث عن طالب برقمه", "اعرض ملخص الرسوم للمدرسة", "ما الذي يمكنك قراءته وتنفيذه؟"],
  guardian: ["كم الرسوم المتبقية على أبنائي؟", "اعرض آخر حضور لابني"],
  principal: ["اعرض ملخص الرسوم للمدرسة", "اعرض أحدث الواجبات المدرسية"],
  teacher: ["اعرض أحدث الواجبات المدرسية", "ابحث عن طالب بالاسم"],
  student: ["اعرض آخر حضور لي", "اعرض أحدث الواجبات المدرسية"],
};
function ToolTrace({ tool }: { tool: SanadToolView }) {
  return (
    <Tool className="mb-2 bg-background/70" defaultOpen={tool.status === "error"}>
      <ToolHeader
        type="dynamic-tool"
        toolName={tool.name}
        title={tool.title}
        state={tool.status === "completed" ? "output-available" : "output-error"}
      />
      <ToolContent>
        <ToolOutput
          output={tool.status === "completed" ? tool.summary : null}
          errorText={tool.status === "error" ? tool.summary : undefined}
        />
      </ToolContent>
    </Tool>
  );
}
function CollectionCard({ preview }: { preview: SanadCollectionPreview }) {
  const execute = useServerFn(executeSanadCollection);
  const qc = useQueryClient();
  const [result, setResult] = useState<Execution | null>(null);
  const mutation = useMutation({
    mutationFn: async (input: { data: { actionId: string } }) =>
      (await execute(input)) as Execution,
    onSuccess: (value) => {
      setResult(value as Execution);
      if (value.status === "succeeded") {
        void qc.invalidateQueries({ queryKey: ["sf"] });
        void qc.invalidateQueries({ queryKey: ["wafeq"] });
      }
    },
    onError: () =>
      setResult({
        status: "unknown",
        message:
          "نتيجة التنفيذ غير معروفة. لا تُنشئ معاينة جديدة؛ أعد المحاولة من هذه البطاقة لتتحقق العملية من مفتاحها الأصلي.",
      }),
  });
  const done = result?.status === "succeeded";
  return (
    <section
      aria-label="معاينة السداد"
      className="w-full space-y-3 rounded-xl border bg-card p-4 text-sm shadow-xs"
    >
      <div className="flex items-start gap-2">
        <ReceiptText className="mt-0.5 size-5 shrink-0 text-primary" />
        <div className="min-w-0">
          <h3 className="font-bold">معاينة السداد — لم يُسجل بعد</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            راجع الطالب والمبلغ والمسدد والبنود قبل التأكيد.
          </p>
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-y py-3">
        <div className="col-span-2">
          <dt className="text-xs text-muted-foreground">الطالب</dt>
          <dd className="font-semibold">
            {preview.studentName} · <bdi>{preview.studentNumber}</bdi>
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">المبلغ</dt>
          <dd className="text-lg font-bold text-primary">
            <bdi>{money(preview.amount)}</bdi> ريال سعودي
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">طريقة السداد</dt>
          <dd>{preview.methodLabel}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">اسم المسدد</dt>
          <dd className="font-semibold">{preview.payerName}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">الموظف المستلم</dt>
          <dd>{preview.receiverName}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">التاريخ</dt>
          <dd>
            <bdi>{preview.paidAt}</bdi>
          </dd>
        </div>
        {preview.outletName && (
          <div>
            <dt className="text-xs text-muted-foreground">منفذ القبض</dt>
            <dd>{preview.outletName}</dd>
          </div>
        )}
        {preview.reference && (
          <div className="col-span-2">
            <dt className="text-xs text-muted-foreground">الرقم المرجعي</dt>
            <dd>
              <bdi>{preview.reference}</bdi>
            </dd>
          </div>
        )}
      </dl>
      <div>
        <h4 className="mb-2 font-semibold">البيان — المبلغ يخص</h4>
        <ul className="space-y-2">
          {preview.allocations.map((row) => (
            <li
              key={row.id}
              className="flex items-start justify-between gap-3 border-b pb-2 last:border-0"
            >
              <span className="min-w-0">{row.label}</span>
              <bdi className="shrink-0 font-semibold">{money(row.amount)}</bdi>
            </li>
          ))}
        </ul>
      </div>
      {preview.notes && (
        <p className="rounded-lg bg-muted/50 p-2 text-xs">ملاحظات: {preview.notes}</p>
      )}
      {!preview.executable && (
        <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs leading-6">
          معاينة فقط: {preview.reason}
        </p>
      )}
      {preview.executable && !done && (
        <Button
          className="w-full"
          disabled={mutation.isPending}
          onClick={() => mutation.mutate({ data: { actionId: preview.actionId! } })}
        >
          <Check className="size-4" />
          {mutation.isPending
            ? "جارٍ التحقق والتنفيذ…"
            : result
              ? "إعادة التحقق من العملية نفسها"
              : "تأكيد وتنفيذ السداد التجريبي"}
        </Button>
      )}
      {result && (
        <div
          role="status"
          className={`rounded-lg p-3 text-xs leading-6 ${done ? "bg-primary/10 text-primary" : "bg-destructive/10 text-destructive"}`}
        >
          <p className="font-semibold">{result.message}</p>
          {result.receiptNumber && (
            <p className="mt-1">
              رقم سند ركاز الداخلي: <bdi>{result.receiptNumber}</bdi>
            </p>
          )}
          {result.replayed && <p className="mt-1">تم استرجاع نتيجة العملية الأصلية دون تكرارها.</p>}
        </div>
      )}
      <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
        <ShieldCheck className="size-3.5" />
        يُعاد فحص الصلاحية والرسوم عند التأكيد، ولا يُرسل أي مستند إلى وافق من هذه المعاينة.
      </p>
    </section>
  );
}

export function Sanad({
  orgId,
  schoolId,
  role,
  roleLabel,
}: {
  orgId: string;
  schoolId: string | null;
  role: string;
  roleLabel: string;
}) {
  useLang();
  const ask = useServerFn(askSanad);
  const year = useWorkspaceYear(schoolId);
  const yearId = year?.year?.id ?? null;
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [busy, setBusy] = useState(false);
  const textarea = useRef<HTMLTextAreaElement | null>(null);
  useEffect(() => {
    setMessages([]);
  }, [orgId, schoolId, role, yearId]);
  useEffect(() => {
    if (open && !busy) textarea.current?.focus();
  }, [open, busy]);
  const mutation = useMutation({
    mutationFn: async (input: {
      data: {
        orgId: string;
        schoolId: string | null;
        yearId: string | null;
        roleLabel: string;
        messages: SanadMessage[];
      };
    }) => (await ask(input)) as SanadReply,
  });
  async function send(value: string) {
    const text = value.trim();
    if (!text || busy) return;
    const history = messages.map((m) => ({
      role: m.role === "assistant" ? ("model" as const) : ("user" as const),
      text: m.text,
    }));
    const next = [
      ...messages,
      {
        id: crypto.randomUUID(),
        role: "user" as const,
        text,
        tools: [],
        action: null,
      },
    ];
    setMessages(next);
    setBusy(true);
    try {
      const reply = await mutation.mutateAsync({
        data: {
          orgId,
          schoolId,
          yearId,
          roleLabel,
          messages: [...history, { role: "user", text }],
        },
      });
      setMessages([
        ...next,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          text: reply.text,
          tools: reply.tools,
          action: reply.action,
        },
      ]);
    } catch (error) {
      setMessages([
        ...next,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          text: sanadRequestError(error),
          tools: [],
          action: null,
        },
      ]);
    } finally {
      setBusy(false);
    }
  }
  const suggestions = (SUGGEST[role] ?? SUGGEST["default"]!).map(tl);
  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="المساعد سند"
          className="fixed bottom-5 end-5 z-40 flex items-center gap-2 rounded-full bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground shadow-lg transition hover:opacity-90"
        >
          <BadgeCheck className="size-5" />
          سند
        </button>
      )}
      {open && (
        <div
          role="dialog"
          aria-label="المساعد سند"
          className="fixed inset-x-2 bottom-2 z-50 flex h-[min(780px,calc(100dvh-1rem))] flex-col overflow-hidden rounded-2xl border bg-card shadow-2xl sm:inset-x-auto sm:end-5 sm:bottom-5 sm:w-[460px]"
        >
          <header className="flex items-center gap-3 border-b bg-primary px-4 py-3 text-primary-foreground">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary-foreground/15">
              <BadgeCheck className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-semibold">سند</p>
              <p className="truncate text-xs opacity-80">
                يقرأ بصلاحيتك ويعرض المعاينة قبل التنفيذ · {roleLabel}
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground"
              onClick={() => setMessages([])}
              aria-label="محادثة جديدة"
              title="محادثة جديدة"
            >
              <Plus className="size-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground"
              onClick={() => setOpen(false)}
              aria-label="إغلاق"
            >
              <X className="size-4" />
            </Button>
          </header>
          <Conversation className="min-h-0 flex-1">
            <ConversationContent className="gap-5 p-4">
              {!messages.length && (
                <ConversationEmptyState
                  className="justify-start p-2 text-start"
                  icon={<Bot className="size-8" />}
                  title="مرحبًا، أنا سند"
                  description="أقرأ السجلات المسموح بها عبر أدوات ظاهرة. التغييرات التجريبية تحتاج معاينة وتأكيدًا مستقلًا، والمحادثة غير محفوظة."
                >
                  <div className="mt-2 flex flex-wrap justify-center gap-2">
                    {suggestions.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => void send(s)}
                        className="rounded-full border bg-background px-3 py-1.5 text-xs hover:bg-muted"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </ConversationEmptyState>
              )}
              {messages.map((message) => (
                <Message key={message.id} from={message.role} className="max-w-full">
                  <MessageContent
                    className={
                      message.role === "user"
                        ? "group-[.is-user]:bg-primary group-[.is-user]:text-primary-foreground"
                        : "w-full max-w-full"
                    }
                  >
                    {message.role === "assistant" ? (
                      <MessageResponse>{message.text}</MessageResponse>
                    ) : (
                      message.text
                    )}
                  </MessageContent>
                  {message.tools.length > 0 && (
                    <div className="w-full max-w-full">
                      {message.tools.map((tool) => (
                        <ToolTrace key={tool.id} tool={tool} />
                      ))}
                    </div>
                  )}
                  {message.action &&
                    ("kind" in message.action ? (
                      message.action.kind === "placement" ? (
                        <SanadPlacementCard preview={message.action} />
                      ) : (
                        <SanadAcademicCard preview={message.action} />
                      )
                    ) : (
                      <CollectionCard preview={message.action} />
                    ))}
                </Message>
              ))}
              {busy && (
                <Shimmer className="text-xs" duration={1.2}>
                  سند يقرأ السجلات المسموح بها ويجهز الإجابة…
                </Shimmer>
              )}
            </ConversationContent>
            <ConversationScrollButton aria-label="الانتقال إلى أحدث رسالة" />
          </Conversation>
          <div className="border-t p-3">
            <PromptInput
              onSubmit={(message) => send(message.text)}
              className="rounded-xl bg-background"
            >
              <PromptInputTextarea
                ref={textarea}
                name="message"
                placeholder="اكتب طلبك، مثل: ابحث عن الطالب 0042…"
                aria-label="رسالة إلى سند"
                disabled={busy}
                className="min-h-12 text-sm"
              />
              <PromptInputFooter>
                <PromptInputTools>
                  <span className="px-2 text-[11px] text-muted-foreground">
                    Enter للإرسال · Shift+Enter لسطر جديد
                  </span>
                </PromptInputTools>
                <PromptInputSubmit
                  {...(busy ? { status: "submitted" as const } : {})}
                  disabled={busy}
                  aria-label="إرسال الرسالة"
                />
              </PromptInputFooter>
            </PromptInput>
          </div>
        </div>
      )}
    </>
  );
}
