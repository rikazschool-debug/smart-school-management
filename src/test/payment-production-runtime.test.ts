// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client.server",()=>({supabaseAdmin:{}}));
import { paymentEnvironment, productionEnvironment, testEnvironment } from "@/lib/payment-gateway.server";
afterEach(()=>vi.unstubAllEnvs());
describe("server production payment boundary",()=>{
 it("does not trust a production-looking URL without the server deployment marker",()=>{vi.stubEnv("SUPABASE_URL","https://api.kalmalki.com");vi.stubEnv("RIKAZ_PAYMENT_RUNTIME","");expect(productionEnvironment()).toBe(false);expect(()=>paymentEnvironment()).toThrow();});
 it("binds the marker to the existing internal backend origin",()=>{vi.stubEnv("SUPABASE_URL","http://supabase-envoy:8000");vi.stubEnv("RIKAZ_PAYMENT_RUNTIME","production");vi.stubEnv("RIKAZ_PAYMENT_DATABASE_ORIGIN","http://supabase-envoy:8000");expect(productionEnvironment()).toBe(true);expect(()=>paymentEnvironment()).not.toThrow();vi.stubEnv("SUPABASE_URL","http://another-backend:8000");expect(productionEnvironment()).toBe(false);expect(()=>paymentEnvironment()).toThrow();});
 it("keeps the cloud test runtime and refuses turning it into production with a marker",()=>{vi.stubEnv("SUPABASE_URL","https://czoaudsfbinpkwqsmhrd.supabase.co");vi.stubEnv("RIKAZ_PAYMENT_RUNTIME","production");vi.stubEnv("RIKAZ_PAYMENT_DATABASE_ORIGIN","https://czoaudsfbinpkwqsmhrd.supabase.co");expect(productionEnvironment()).toBe(false);expect(()=>testEnvironment()).not.toThrow();});
});
