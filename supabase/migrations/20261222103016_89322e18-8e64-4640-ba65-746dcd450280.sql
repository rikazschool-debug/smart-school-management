CREATE TABLE public.cpay_test_merchants (gateway_id uuid NOT NULL REFERENCES public.pg_gateways(id), merchant_id bigint NOT NULL CHECK(merchant_id>0), school_id uuid NOT NULL REFERENCES public.schools(id), org_id uuid NOT NULL REFERENCES public.organizations(id), product_id bigint NOT NULL CHECK(product_id>0), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(gateway_id,merchant_id), UNIQUE(gateway_id,school_id));
GRANT ALL ON public.cpay_test_merchants TO service_role;
ALTER TABLE public.cpay_test_merchants ENABLE ROW LEVEL SECURITY;
CREATE POLICY cpay_test_merchants_service ON public.cpay_test_merchants FOR ALL TO service_role USING(true) WITH CHECK(true);
CREATE INDEX cpay_test_merchants_school ON public.cpay_test_merchants(school_id);
CREATE INDEX cpay_test_merchants_org ON public.cpay_test_merchants(org_id);
CREATE TABLE public.cpay_test_orders (request_id uuid PRIMARY KEY REFERENCES public.pg_requests(id), gateway_id uuid NOT NULL, merchant_id bigint NOT NULL, invoice_no text NOT NULL CHECK(invoice_no ~ '^[A-Za-z0-9]{1,25}$'), order_id bigint NOT NULL CHECK(order_id>0), gateway_revision integer NOT NULL, cpay_transaction_id bigint CHECK(cpay_transaction_id>0), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), FOREIGN KEY(gateway_id,merchant_id) REFERENCES public.cpay_test_merchants(gateway_id,merchant_id), UNIQUE(gateway_id,invoice_no), UNIQUE(gateway_id,order_id), UNIQUE(gateway_id,cpay_transaction_id));
GRANT ALL ON public.cpay_test_orders TO service_role;
ALTER TABLE public.cpay_test_orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY cpay_test_orders_service ON public.cpay_test_orders FOR ALL TO service_role USING(true) WITH CHECK(true);
CREATE INDEX cpay_test_orders_merchant ON public.cpay_test_orders(gateway_id,merchant_id);
CREATE TABLE public.cpay_test_notifications (gateway_id uuid NOT NULL REFERENCES public.pg_gateways(id), guid uuid NOT NULL, request_id uuid NOT NULL REFERENCES public.pg_requests(id), body_hash text NOT NULL CHECK(body_hash ~ '^[a-f0-9]{64}$'), result jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(gateway_id,guid));
GRANT ALL ON public.cpay_test_notifications TO service_role;
ALTER TABLE public.cpay_test_notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY cpay_test_notifications_service ON public.cpay_test_notifications FOR ALL TO service_role USING(true) WITH CHECK(true);
CREATE INDEX cpay_test_notifications_request ON public.cpay_test_notifications(request_id);
CREATE TRIGGER cpay_test_merchants_touch BEFORE UPDATE ON public.cpay_test_merchants FOR EACH ROW EXECUTE FUNCTION public._pg_touch();
CREATE TRIGGER cpay_test_orders_touch BEFORE UPDATE ON public.cpay_test_orders FOR EACH ROW EXECUTE FUNCTION public._pg_touch();
CREATE TRIGGER cpay_test_notifications_touch BEFORE UPDATE ON public.cpay_test_notifications FOR EACH ROW EXECUTE FUNCTION public._pg_touch();
CREATE FUNCTION public._cpay_test_merchant_save(_actor uuid,_gateway uuid,_school uuid,_merchant bigint,_product bigint) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE g pg_gateways; old_sub text:=current_setting('request.jwt.claim.sub',true); old_claims text:=current_setting('request.jwt.claims',true);
BEGIN
SELECT * INTO g FROM pg_gateways WHERE id=_gateway FOR UPDATE;
PERFORM set_config('request.jwt.claim.sub',_actor::text,true); PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',_actor,'role','authenticated')::text,true);
IF g.id IS NULL OR g.config->>'environment' IS DISTINCT FROM 'test' OR NOT coalesce(is_org_owner(g.org_id),false) OR NOT section_enabled(g.org_id,'integrations') OR NOT EXISTS(SELECT 1 FROM schools s JOIN pg_school_gateways p ON p.school_id=s.id WHERE s.id=_school AND s.org_id=g.org_id AND s.is_active AND p.gateway_id=g.id AND p.org_id=g.org_id AND p.environment='test') THEN RAISE EXCEPTION 'cpay_test_scope' USING errcode='42501'; END IF;
IF EXISTS(SELECT 1 FROM cpay_test_orders o JOIN cpay_test_merchants m ON m.gateway_id=o.gateway_id AND m.merchant_id=o.merchant_id WHERE m.gateway_id=_gateway AND m.school_id=_school) THEN RAISE EXCEPTION 'cpay_test_mapping_locked'; END IF;
INSERT INTO cpay_test_merchants(gateway_id,merchant_id,school_id,org_id,product_id) VALUES(_gateway,_merchant,_school,g.org_id,_product);
INSERT INTO pg_events(org_id,gateway_id,actor_id,event) VALUES(g.org_id,g.id,_actor,'cpay_test_merchant_bound');
PERFORM set_config('request.jwt.claim.sub',coalesce(old_sub,''),true); PERFORM set_config('request.jwt.claims',coalesce(old_claims,''),true);
END $$;
CREATE FUNCTION public._cpay_test_bind(_request uuid,_merchant bigint,_invoice text,_order bigint) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r pg_requests; g pg_gateways; m cpay_test_merchants; b cpay_test_orders;
BEGIN
SELECT * INTO r FROM pg_requests WHERE id=_request FOR UPDATE; SELECT * INTO g FROM pg_gateways WHERE id=r.gateway_id;
SELECT * INTO m FROM cpay_test_merchants WHERE gateway_id=r.gateway_id AND merchant_id=_merchant;
IF r.id IS NULL OR g.config->>'environment' IS DISTINCT FROM 'test' OR m.school_id IS DISTINCT FROM r.school_id OR m.org_id IS DISTINCT FROM r.org_id OR g.org_id IS DISTINCT FROM r.org_id OR g.revision IS DISTINCT FROM r.gateway_revision OR r.transaction_id IS DISTINCT FROM _order::text OR r.currency<>'SAR' OR NOT EXISTS(SELECT 1 FROM students s JOIN sf_obligations f ON f.student_id=s.id WHERE s.id=r.student_id AND s.school_id=r.school_id AND f.id=r.obligation_id AND f.school_id=r.school_id) THEN RAISE EXCEPTION 'cpay_test_binding_mismatch'; END IF;
SELECT * INTO b FROM cpay_test_orders WHERE request_id=r.id;
IF b.request_id IS NOT NULL THEN IF b.merchant_id IS DISTINCT FROM _merchant OR b.invoice_no IS DISTINCT FROM _invoice OR b.order_id IS DISTINCT FROM _order THEN RAISE EXCEPTION 'cpay_test_binding_immutable'; END IF; RETURN; END IF;
INSERT INTO cpay_test_orders(request_id,gateway_id,merchant_id,invoice_no,order_id,gateway_revision) VALUES(r.id,r.gateway_id,_merchant,_invoice,_order,r.gateway_revision);
INSERT INTO pg_events(org_id,gateway_id,request_id,event) VALUES(r.org_id,r.gateway_id,r.id,'cpay_test_order_bound');
END $$;
CREATE FUNCTION public._cpay_test_confirm(_gateway uuid,_merchant bigint,_invoice text,_transaction bigint,_status integer,_amount numeric,_due numeric,_product bigint,_guid uuid,_hash text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE b cpay_test_orders; r pg_requests; g pg_gateways; m cpay_test_merchants; n cpay_test_notifications; outcome jsonb;
BEGIN
SELECT * INTO b FROM cpay_test_orders WHERE gateway_id=_gateway AND merchant_id=_merchant AND invoice_no=_invoice FOR UPDATE;
SELECT * INTO r FROM pg_requests WHERE id=b.request_id FOR UPDATE; SELECT * INTO g FROM pg_gateways WHERE id=_gateway;
SELECT * INTO m FROM cpay_test_merchants WHERE gateway_id=_gateway AND merchant_id=_merchant;
IF b.request_id IS NULL OR g.config->>'environment' IS DISTINCT FROM 'test' OR r.gateway_id IS DISTINCT FROM g.id OR r.gateway_revision IS DISTINCT FROM g.revision OR b.gateway_revision IS DISTINCT FROM g.revision OR m.product_id IS DISTINCT FROM _product OR m.org_id IS DISTINCT FROM r.org_id OR m.school_id IS DISTINCT FROM r.school_id OR g.org_id IS DISTINCT FROM r.org_id OR r.transaction_id IS DISTINCT FROM b.order_id::text OR r.currency<>'SAR' OR _amount IS DISTINCT FROM r.amount OR _due IS DISTINCT FROM r.amount OR _transaction IS NULL OR _transaction<=0 OR _guid IS NULL OR _hash IS NULL OR _hash !~ '^[a-f0-9]{64}$' OR NOT section_enabled(r.org_id,'integrations') OR NOT EXISTS(SELECT 1 FROM schools s JOIN pg_school_gateways p ON p.school_id=s.id WHERE s.id=r.school_id AND s.org_id=r.org_id AND s.is_active AND p.gateway_id=r.gateway_id AND p.org_id=r.org_id AND p.environment='test' AND p.is_default) OR NOT EXISTS(SELECT 1 FROM students s JOIN sf_obligations f ON f.student_id=s.id WHERE s.id=r.student_id AND s.school_id=r.school_id AND f.id=r.obligation_id AND f.school_id=r.school_id) THEN RAISE EXCEPTION 'cpay_test_confirmation_mismatch'; END IF;
IF _status NOT IN(1,2,4,5,6,7,8,9,10,11,12,13,14) THEN RAISE EXCEPTION 'cpay_test_unknown_status'; END IF;
IF b.cpay_transaction_id IS NOT NULL AND b.cpay_transaction_id IS DISTINCT FROM _transaction THEN RAISE EXCEPTION 'cpay_test_transaction_conflict'; END IF;
SELECT * INTO n FROM cpay_test_notifications WHERE gateway_id=_gateway AND guid=_guid;
IF n.guid IS NOT NULL THEN IF n.request_id IS DISTINCT FROM r.id OR n.body_hash IS DISTINCT FROM _hash THEN RAISE EXCEPTION 'cpay_test_replay_conflict'; END IF; RETURN n.result||jsonb_build_object('duplicate',true); END IF;
IF _status IN(5,10) THEN
UPDATE cpay_test_orders SET cpay_transaction_id=_transaction WHERE request_id=r.id;
outcome:=_pg_confirm(r.id,'paid',r.transaction_id,r.id::text,_amount,r.currency);
IF outcome->>'status' IS DISTINCT FROM 'paid' THEN RAISE EXCEPTION 'cpay_test_collection_refused'; END IF;
ELSE outcome:=jsonb_build_object('status',r.status,'duplicate',false); END IF;
INSERT INTO cpay_test_notifications(gateway_id,guid,request_id,body_hash,result) VALUES(_gateway,_guid,r.id,_hash,outcome);
RETURN outcome;
END $$;
CREATE FUNCTION public._cpay_test_order_get(_gateway uuid,_order bigint) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT to_jsonb(b)||jsonb_build_object('amount',r.amount,'currency',r.currency,'status',r.status,'school_id',r.school_id) FROM cpay_test_orders b JOIN pg_requests r ON r.id=b.request_id JOIN pg_gateways g ON g.id=b.gateway_id JOIN cpay_test_merchants m ON m.gateway_id=b.gateway_id AND m.merchant_id=b.merchant_id WHERE b.gateway_id=_gateway AND b.order_id=_order AND g.config->>'environment'='test' AND g.revision=b.gateway_revision AND r.gateway_revision=g.revision AND m.school_id=r.school_id AND m.org_id=r.org_id $$;
REVOKE ALL ON FUNCTION public._cpay_test_merchant_save(uuid,uuid,uuid,bigint,bigint),public._cpay_test_bind(uuid,bigint,text,bigint),public._cpay_test_confirm(uuid,bigint,text,bigint,integer,numeric,numeric,bigint,uuid,text),public._cpay_test_order_get(uuid,bigint) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public._cpay_test_merchant_save(uuid,uuid,uuid,bigint,bigint),public._cpay_test_bind(uuid,bigint,text,bigint),public._cpay_test_confirm(uuid,bigint,text,bigint,integer,numeric,numeric,bigint,uuid,text),public._cpay_test_order_get(uuid,bigint) TO service_role;