// 실제 배포 환경의 연결: Supabase(service_role) + Gemini API
import { createClient } from 'npm:@supabase/supabase-js@2';
import type { Deps } from './handlers.ts';

function secretKey(): string {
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

export function realDeps(): Deps {
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, secretKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const apiKey = Deno.env.get('GEMINI_API_KEY') || '';
  const model = Deno.env.get('GEMINI_MODEL') || 'gemini-flash-latest';

  return {
    rpc: async (fn, args) => {
      const { data, error } = await admin.rpc(fn, args);
      if (error) console.error('rpc error', fn, error.message);
      return { data, error };
    },
    gemini: async (body) => {
      if (!apiKey) throw new Error('GEMINI_API_KEY missing');
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 30000);
      try {
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          body: JSON.stringify(body),
          signal: ctrl.signal,
        });
        if (!res.ok) {
          const t = await res.text();
          console.error('gemini error', res.status, t.slice(0, 300));
          throw new Error('gemini ' + res.status);
        }
        return await res.json();
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
