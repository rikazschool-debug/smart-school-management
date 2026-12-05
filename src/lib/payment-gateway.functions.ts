import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { gatewaySchema } from "./payment-gateway";

const ids=z.object({orgId:z.string().uuid(),gatewayId:z.string().uuid()});
export const savePaymentGateway=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(z.object({orgId:z.string().uuid(),id:z.string().uuid().nullable(),config:gatewaySchema,credentials:z.object({key:z.string().max(4000),username:z.string().max(200),password:z.string().max(4000),webhook:z.string().max(4000)})})).handler(async({data,context})=>{
  const own=await context.supabase.rpc("is_org_owner",{_org:data.orgId});if(own.error || own.data!==true) throw new Error("غير مصرح");
  const s=await import("./payment-gateway.server");s.testEnvironment();if(data.config.environment!=="test") throw new Error("الإنتاج غير متاح دون اعتماد منفصل");
  if(data.config.auth==="basic" ? !data.credentials.username || !data.credentials.password : !data.credentials.key) throw new Error("بيانات المصادقة مطلوبة");
  if(data.config.verification==="hmac-sha256" && data.credentials.webhook.length<16) throw new Error("سر توقيع الإشعارات مطلوب");
  const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
  const r=await supabaseAdmin.rpc("_pg_save",{_actor:context.userId,_org:data.orgId,_id:data.id,_config:data.config,_cipher:await s.encryptCredentials(data.credentials,data.orgId)} as never);
  if(r.error) throw new Error("تعذّر حفظ البوابة؛ لا يمكن تعديل بوابة مستخدمة قبل إنهاء طلباتها وتعطيلها");return {id:String(r.data)};
});
export const testPaymentGateway=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(ids.extend({payment:z.boolean()})).handler(async({data,context})=>{
  const own=await context.supabase.rpc("pg_list",{_org:data.orgId});if(own.error || !Array.isArray(own.data) || !own.data.some(g=>g && typeof g==="object" && "id" in g && g["id"]===data.gatewayId)) throw new Error("غير مصرح");
  const s=await import("./payment-gateway.server");const g=await s.gateway(data.gatewayId);const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
  try {
    if(g.config.verification==="unsupported") throw new Error("طريقة التحقق غير مدعومة؛ التفعيل موقوف");
    await s.provider(g.config,g.credentials,g.config.queryPath.replace("{id}","test"),"GET");
    if(data.payment) {
      if(!g.config.simulated) throw new Error("دفعة المزوّد التجريبية تحتاج تنفيذ رحلة موثّقة؛ لم تُنفّذ دفعة خارجية");
      const {createPaymentBody,fieldValue}=await import("./payment-gateway");
      const created=await s.provider(g.config,g.credentials,g.config.createPath,g.config.createMethod,createPaymentBody(g.config,1,crypto.randomUUID()));
      if(!fieldValue(created,g.config.urlField)||!fieldValue(created,g.config.transactionField))throw new Error("فشل حقول استجابة إنشاء الدفع");
      const id=crypto.randomUUID(),transaction=crypto.randomUUID();const body=s.simulatedPayload(g.config,{id,amount:1,transaction_id:transaction},g.config.success);
      if(g.config.verification==="hmac-sha256") { const {createHmac}=await import("node:crypto");const raw=JSON.stringify(body),secret=String(g.credentials["webhook"]??"");if(!s.validSignature(secret,raw,createHmac("sha256",secret).update(raw).digest("hex"))) throw new Error("فشل التوقيع"); }
      const {verifiedPayment}=await import("./payment-gateway");const p=verifiedPayment(g.config,body);if(p.amount!==1 || p.reference!==id || p.transaction!==transaction || p.currency!=="SAR" || p.status!=="paid") throw new Error("فشل مطابقة الاستجابة");
    }
    const r=await supabaseAdmin.from("pg_gateways").update({last_test_at:new Date().toISOString(),last_test_ok:true,last_error:null,...(data.payment?{last_payment_test_at:new Date().toISOString()}: {})}).eq("id",data.gatewayId).eq("revision",g.row.revision);if(r.error) throw new Error("تعذر حفظ الاختبار");
    return {ok:true,text:data.payment?"دفعة محاكاة متحقق منها — لا تحصيل فعلي":g.config.simulated?"نجح اختبار الاتصال — مزوّد محاكى":"نجح اختبار الاتصال — بيئة المزوّد التجريبية"};
  } catch(e) {const text=e instanceof Error?e.message:"تعذّر الاختبار";await supabaseAdmin.from("pg_gateways").update({last_test_ok:false,last_error:text}).eq("id",data.gatewayId).eq("revision",g.row.revision);return {ok:false,text};}
});
export const startGuardianPayment=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(z.object({studentId:z.string().uuid(),obligationId:z.string().uuid(),amount:z.number().positive(),key:z.string().uuid(),origin:z.string().url()})).handler(async({data,context})=>{
  const s=await import("./payment-gateway.server");s.testEnvironment();
  // Origin is used only for the explicitly simulated hosted page, never an external API destination.
  const {getRequest}=await import("@tanstack/react-start/server");const origin=new URL(getRequest().url).origin;if(new URL(data.origin).origin!==origin) throw new Error("عنوان عودة غير مسموح");
  const r=await context.supabase.rpc("pg_begin",{_student:data.studentId,_obligation:data.obligationId,_amount:data.amount,_key:data.key});if(r.error) throw new Error(r.error.message);
  const row=r.data as {id?:string}|null;if(!row?.id) throw new Error("تعذّر إنشاء طلب الدفع");return s.createHosted(row.id,origin);
});
export const verifyGuardianPayment=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator(z.object({requestId:z.string().uuid(),simulation:z.enum(["paid","failed","cancelled"]).optional()})).handler(async({data,context})=>{
  const permitted=await context.supabase.rpc("pg_request_get",{_request:data.requestId});if(permitted.error) throw new Error("غير مصرح");
  const s=await import("./payment-gateway.server");const r=await s.paymentRequest(data.requestId),g=await s.gateway(r.gateway_id);let body:unknown;
  if(g.config.simulated){if(!data.simulation) return {status:r.status}; body=s.simulatedPayload(g.config,{id:r.id,amount:Number(r.amount),transaction_id:r.transaction_id??""},data.simulation==="paid"?g.config.success:data.simulation==="failed"?g.config.failure:g.config.cancelled);}
  else {if(data.simulation) throw new Error("المحاكاة غير متاحة لهذه البوابة");if(g.config.verification!=="query") return {status:r.status};body=await s.provider(g.config,g.credentials,g.config.queryPath.replace("{id}",encodeURIComponent(r.transaction_id??"")),"GET");}
  return s.confirm(r.id,g.config,body);
});