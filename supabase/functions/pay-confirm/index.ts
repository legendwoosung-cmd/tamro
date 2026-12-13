// 이용권 결제 승인 (토스페이먼츠)
// 결제창이 successUrl로 돌려준 paymentKey·orderId·amount를 받아
//  1) DB 주문과 금액이 같은지 확인하고  2) 토스페이먼츠 승인 API로 승인한 뒤  3) 주문을 '결제 완료'로 바꾼다.
// 시크릿 키는 Supabase 비밀값 TOSS_SECRET_KEY 에만 둔다 (코드·저장소에 넣지 않는다).
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

function serviceKey(): string {
  const raw = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (raw) {
    try {
      const keys = JSON.parse(raw);
      const k = keys.default ?? Object.values(keys)[0];
      if (typeof k === 'string' && k) return k;
    } catch {
      // 아래 기존 키로 대체
    }
  }
  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!legacy) throw new Error('service key missing');
  return legacy;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: '잘못된 요청이에요.' }, 405);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: '잘못된 요청이에요.' }, 400);
  }
  const paymentKey = String(body.paymentKey ?? '');
  const orderId = String(body.orderId ?? '');
  const amount = Number(body.amount);
  if (!paymentKey || paymentKey.length > 200 || !/^[A-Za-z0-9_-]{6,64}$/.test(orderId) || !Number.isInteger(amount)) {
    return json({ error: '결제 정보가 올바르지 않아요.' }, 400);
  }

  const tossKey = Deno.env.get('TOSS_SECRET_KEY') ?? '';
  if (!tossKey) return json({ error: '결제 승인 키가 아직 연결되지 않았어요. 탐로 팀에 알려 주세요.' }, 503);

  const db = createClient(Deno.env.get('SUPABASE_URL')!, serviceKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: order, error } = await db.from('orders').select('*').eq('order_id', orderId).maybeSingle();
  if (error) return json({ error: '주문을 확인하지 못했어요. 잠시 뒤 다시 시도해 주세요.' }, 500);
  if (!order) return json({ error: '주문을 찾을 수 없어요.' }, 404);

  const done = (o: Record<string, unknown>) => ({
    ok: true, plan: o.plan, amount: o.amount, orderName: o.order_name, buyer: o.buyer,
    method: o.method, approvedAt: o.approved_at, receiptUrl: o.receipt_url, testMode: o.test_mode,
  });
  if (order.status === 'paid') return json(done(order)); // 새로고침해도 한 번만 승인

  // 화면에서 금액을 바꿔 보낸 경우: 승인하지 않는다
  if (order.amount !== amount) {
    await db.from('orders').update({ status: 'failed', fail_reason: 'amount_mismatch' }).eq('order_id', orderId);
    return json({ error: '결제 금액이 주문과 달라서 승인하지 않았어요.' }, 400);
  }

  let res: Response, pay: Record<string, any> = {};
  try {
    res = await fetch('https://api.tosspayments.com/v1/payments/confirm', {
      method: 'POST',
      headers: { Authorization: 'Basic ' + btoa(tossKey + ':'), 'Content-Type': 'application/json' },
      body: JSON.stringify({ paymentKey, orderId, amount }),
    });
    pay = await res.json().catch(() => ({}));
  } catch {
    return json({ error: '결제사에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.' }, 502);
  }
  if (!res.ok) {
    await db.from('orders').update({ status: 'failed', fail_reason: String(pay.code ?? res.status) }).eq('order_id', orderId);
    return json({ error: pay.message || '결제 승인에 실패했어요.' }, 400);
  }

  const upd = {
    status: 'paid',
    payment_key: paymentKey,
    method: pay.method ?? null,
    receipt_url: pay.receipt?.url ?? null,
    approved_at: pay.approvedAt ?? new Date().toISOString(),
    test_mode: tossKey.startsWith('test_'),
  };
  await db.from('orders').update(upd).eq('order_id', orderId);
  return json(done({ ...order, ...upd }));
});
