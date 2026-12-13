import { supabase } from "@/integrations/supabase/client";
import { queryOptions } from "@tanstack/react-query";
export async function ieRpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const r = await supabase.rpc(name as never, args as never);
  if (r.error) { const message=r.error.message;
    throw new Error(/forbidden/.test(message)?"لا تملك صلاحية التحليل أو مصدره في النطاق الحالي.":/paused/.test(message)?"المحرك موقوف؛ لا تبدأ تشغيلًا جديدًا.":/invalid|bounded|contract/.test(message)?"المدخلات غير صالحة أو خارج حدود الاختبار.":/budget|concurrent/.test(message)?'بلغت المؤسسة حد التشغيل الآمن؛ ألغِ الطلبات المنتظرة أو انتظر انتهاء التشغيل.':/stale|locked/.test(message)?"الدراسة تغيرت أو أصبحت مقفلة؛ أعد فتح النسخة الحالية.":message);
  }
  return r.data as T;
}
export type IeContext = { org: string; school: string | null; year: string | null };
export type IeCaps = { caps: Record<string, boolean>; paused: boolean };
export function ieCapsOptions(c: IeContext, user: string) {
  return queryOptions({ queryKey: ["intelligence", user, c.org, c.school, c.year, "caps"], staleTime: 0, refetchInterval: 5000, retry: false,
    queryFn: () => ieRpc<IeCaps>("ie_me", { _org: c.org, _school: c.school, _year: c.year }) });
}
export function ieListOptions<T>(c: IeContext, user: string, kind: string) {
  return queryOptions({ queryKey: ["intelligence", user, c.org, c.school, c.year, kind], staleTime: 0, refetchInterval: 5000, retry: false,
    queryFn: () => ieRpc<T[]>("ie_list", { _org: c.org, _school: c.school, _year: c.year, _kind: kind }) });
}
