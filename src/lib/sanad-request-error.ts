/** Safe transport messages only; application-level access refusals arrive as SanadReply. */
export function sanadRequestError(error: unknown): string {
  const value = error && typeof error === "object" ? (error as Record<string, unknown>) : {};
  const status = value["status"] ?? value["statusCode"];
  if (status === 401 || (error instanceof Error && error.message === "Unauthorized"))
    return "انتهت جلسة الدخول أو لم تُرسل. سجّل الدخول مجددًا ثم أعد الطلب؛ لم تُنفذ أي عملية.";
  if (status === 403)
    return "رُفض الوصول إلى سند. تحقق من الحساب والنطاق المصرح به؛ لم تُنفذ أي عملية.";
  return "تعذر الوصول إلى سند. لم تُنفذ أي عملية؛ أعد المحاولة.";
}
