'use strict';

// ===== 여기만 채워 주세요 =====
// Supabase 대시보드 > Project Settings > API 에서 복사
const SUPABASE_URL = 'https://YOUR-PROJECT.supabase.co';
const SUPABASE_ANON_KEY = 'YOUR-ANON-KEY';
// ==============================

const RANK_TABLE = 'pang_scores';
const PENDING_KEY = 'sign_pang_pending_scores_v1';
const OWNER_KEY = 'sign_pang_owner_key_v1';
let memoryOwner = '';

const ranking = (() => {
  const configured = !SUPABASE_URL.includes('YOUR-PROJECT') && !SUPABASE_ANON_KEY.includes('YOUR-ANON');
  const headers = {
    apikey: SUPABASE_ANON_KEY,
    Authorization: 'Bearer ' + SUPABASE_ANON_KEY,
    'Content-Type': 'application/json',
  };

  function loadPending() {
    try {
      return JSON.parse(localStorage.getItem(PENDING_KEY)) ?? [];
    } catch {
      return [];
    }
  }

  function savePending(list) {
    try {
      localStorage.setItem(PENDING_KEY, JSON.stringify(list.slice(-200)));
    } catch {}
  }

  async function request(path, options = {}) {
    const response = await fetch(SUPABASE_URL + '/rest/v1/' + path, {
      ...options,
      headers: { ...headers, ...options.headers },
    });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    return response.status === 204 ? null : response.json();
  }

  // 올리지 못한 기록을 모아 두었다가 다시 보냅니다 (중복은 attempt_id로 막음)
  async function flush() {
    if (!configured) return;
    const pending = loadPending();
    if (!pending.length) return;
    try {
      await request(RANK_TABLE + '?on_conflict=attempt_id', {
        method: 'POST',
        headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
        body: JSON.stringify(pending),
      });
      savePending([]);
    } catch {
      // 인터넷이 없으면 다음 번에 다시 시도합니다.
    }
  }

  function enqueue(row) {
    if (!configured) return;
    savePending([...loadPending().filter(item => item.attempt_id !== row.attempt_id), row]);
    flush();
  }

  function top(stage, limit = 10) {
    const query = 'stage=eq.' + stage +
      '&select=nickname,score,solved,created_at' +
      '&order=score.desc,created_at.asc&limit=' + limit;
    return request(RANK_TABLE + '?' + query);
  }

  // 이 기기만 아는 임의의 키 (닉네임을 처음 만든 기기인지 구분용)
  function ownerKey() {
    try {
      let key = localStorage.getItem(OWNER_KEY);
      if (!key) {
        key = crypto.randomUUID();
        localStorage.setItem(OWNER_KEY, key);
      }
      return key;
    } catch {
      if (!memoryOwner) memoryOwner = crypto.randomUUID();
      return memoryOwner;
    }
  }

  // true: 사용할 수 있음 (새 닉네임이거나 이 기기가 만든 닉네임)
  // false: 다른 기기가 이미 쓰고 있음
  async function claim(nickname) {
    if (!configured) return true;
    try {
      return await request('rpc/claim_nickname', {
        method: 'POST',
        body: JSON.stringify({ p_nick: nickname, p_owner: ownerKey() }),
      });
    } catch {
      return true; // 인터넷 문제로 확인을 못 하면 막지 않습니다.
    }
  }

  return { configured, enqueue, flush, top, claim };
})();
