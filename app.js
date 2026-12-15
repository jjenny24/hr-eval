// 인사평가 시스템 · 화면 로직
// 데이터와 권한 규칙은 Supabase(supabase/*.sql)에 있고, 이 파일은 화면만 그립니다.
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_ANON_KEY, COMPANY_DOMAIN } from './config.js';

const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true } });
window.__sb = sb; // 문제 확인용

/* ---------- 상수 ---------- */
const CV = { 5: 100, 4: 83, 3: 75, 2: 70, 1: 60 };
const SL = { 5: '매우 우수', 4: '우수', 3: '보통', 2: '다소 부족', 1: '부족' };
const G8 = ['S', 'E+', 'E', 'E-', 'G+', 'G', 'G-', 'D'], G8C = [95, 90, 86, 82, 78, 74, 65, -Infinity];
const p2g = p => p == null ? '' : G8[G8C.findIndex(c => p >= c)]; // 하한 포함
const g2n = g => 8 - G8.indexOf(g);
const gcl = g => ({ 'E+': 'Ep', 'E-': 'Em', 'G+': 'Gp', 'G-': 'Gm' }[g] || g);
const gb = g => g ? `<span class="g ${gcl(g)}">${g}</span>` : '<span class="g x">–</span>';
const TOPIC = ['① 데이터 분석·시각화', '② 콘텐츠·비주얼 제작', '③ 상품 기획·소싱', '④ 고객 응대·CS', '⑤ 업무 자동화·프로세스', '⑥ AI 인프라·보안·제도'];
const PTL = { 1: '+1 개인 업무 개선 (월 4시간 이상 절감)', 3: '+3 조직 확산 (3명 또는 2개 부서 이상)', 5: '+5 사업 성과 (분기 효과 500만 원 이상)' };
const EFFECT = ['비용 절감', '시간 절감', '매출 기여', '리스크·품질'];
const HRCAT = ['S·E+ 인원 조정 (calibration)', '근태 (지각·무단결근)', '회사 금전적 손실', '보안자료 유출', '행사 불참', '평가자 성향·보복성 평가', '점수 몰아주기', '기타'];
const KIND = { goal: '목표 수립', agree: '목표 합의', self: '본인평가', ai: 'AI 성과 사례 제출', r1: '1차 평가', r2: '2차 평가', hr: 'HR 검증·조정' };
const ROLEN = { super: '최고 관리자', hr: 'HR 관리자', viewer: '결과 열람' };
const GST = { none: ['미작성', 'bad'], draft: ['작성중', 'warn'], req: ['합의요청', 'warn'], ok: ['확정', 'ok'], rej: ['반려', 'bad'] };
const SST = { none: ['미작성', 'bad'], draft: ['작성중', 'warn'], sub: ['제출', 'ok'] };
const PST = { planned: ['예정', ''], active: ['진행 중', 'ac'], closed: ['마감', 'ok'] };
const FMAX = 5;

/* ---------- 도구 ---------- */
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const tag = (m, k) => { const [t, c] = m[k] || m.none; return `<span class="tag ${c}">${t}</span>`; };
const fd = s => { if (!s) return ''; const d = new Date(s + (s.length == 10 ? 'T00:00:00' : '')); return `${d.getMonth() + 1}/${d.getDate()}(${'일월화수목금토'[d.getDay()]})`; };
const today = () => new Date().toLocaleDateString('sv-SE');
const n1 = v => v == null ? '–' : Number(v).toFixed(1);
const val = id => { const e = document.getElementById(id); return e ? (e.type == 'checkbox' ? e.checked : e.value) : undefined; };
const sel = (id, opts, v, extra = '') => `<select id="${id}" ${extra}>${opts.map(o => { const [a, b] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(a)}" ${String(v ?? '') == String(a) ? 'selected' : ''}>${esc(b)}</option>`; }).join('')}</select>`;
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), 3600); }
function cleanErr(e) { const m = e?.message || String(e); if (/row-level security|permission denied/.test(m)) return '권한이 없습니다'; return m.replace(/^.*?ERROR:\s*/, ''); }
async function q(p) { const { data, error } = await p; if (error) throw error; return data; }
async function run(fn, ok) { document.body.classList.add('busy'); try { await fn(); if (ok) toast(ok); return true; } catch (e) { console.error(e); toast(cleanErr(e)); return false; } finally { document.body.classList.remove('busy'); } }
const wavg = (goals, scoreOf) => { if (!goals.length || goals.some(g => !scoreOf(g))) return null; const w = goals.reduce((a, g) => a + g.weight, 0); return w ? Math.round(goals.reduce((a, g) => a + CV[scoreOf(g)] * g.weight, 0) / w * 10) / 10 : null; };

/* ---------- 상태 ---------- */
const S = { me: null, role: null, emp: {}, periods: [], sch: [], asg: [], pid: null, view: 'me', tab: 'home', sel: {} };
const empName = id => S.emp[id]?.name || '–';
const per = () => S.periods.find(p => p.id == S.pid);
const myAsg = pid => S.asg.find(a => a.period_id == pid && a.employee_id == S.me.id);
const reports = (pid, k) => S.asg.filter(a => a.period_id == pid && a[k] == S.me.id).sort((a, b) => empName(a.employee_id).localeCompare(empName(b.employee_id), 'ko'));
const isHR = () => ['super', 'hr'].includes(S.role);
const schOf = (pid, k) => S.sch.find(x => x.period_id == pid && x.kind == k);
const editableP = p => p && p.status != 'closed';

/* ---------- 로그인 ---------- */
$('#lgF').addEventListener('submit', async e => {
  e.preventDefault();
  const email = $('#lgE').value.trim().toLowerCase(), password = $('#lgP').value;
  const er = $('#lgErr'); er.textContent = '';
  if (!email.endsWith(COMPANY_DOMAIN)) { er.textContent = `회사 이메일(${COMPANY_DOMAIN})로 로그인해 주세요.`; return; }
  if (!password) { er.textContent = '비밀번호를 입력해 주세요.'; return; }
  $('#lgBtn').disabled = true;
  const { error } = await sb.auth.signInWithPassword({ email, password });
  $('#lgBtn').disabled = false;
  if (error) { er.textContent = /Invalid login/.test(error.message) ? '이메일 또는 비밀번호가 맞지 않습니다.' : error.message; return; }
  await boot();
});
async function logout() { await sb.auth.signOut(); location.hash = ''; location.reload(); }

async function boot() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { document.body.classList.add('lo'); setTimeout(() => $('#lgE')?.focus(), 0); return; }
  try {
    const email = session.user.email.toLowerCase();
    const emps = await q(sb.from('employees').select('*'));
    emps.forEach(e => S.emp[e.id] = e);
    S.me = emps.find(e => e.email == email);
    if (!S.me) { await sb.auth.signOut(); document.body.classList.add('lo'); $('#lgErr').textContent = '직원 명단에 없는 계정입니다. HR팀에 문의해 주세요.'; return; }
    S.role = (await q(sb.from('admins').select('role').eq('employee_id', S.me.id)))[0]?.role || null;
    await loadCore();
    S.mustChange = !!session.user.user_metadata?.must_change_password;
  } catch (e) { console.error(e); toast(cleanErr(e)); return; }
  document.body.classList.remove('lo');
  $('#meChip').innerHTML = `${esc(S.me.name)} · ${S.role ? ROLEN[S.role] : '직원'}<button class="sm" data-act="logout">로그아웃</button>`;
  const h = location.hash.slice(1).split('-');
  const vs = views();
  if (h[0] && vs[h[0]] && vs[h[0]].tabs.some(t => t[0] == h[1])) { S.view = h[0]; S.tab = h[1]; }
  else { S.view = Object.keys(vs)[0]; S.tab = vs[S.view].tabs[0][0]; }
  if (S.mustChange) { S.view = 'me'; S.tab = 'pw'; }
  render();
}
async function loadCore() {
  S.periods = await q(sb.from('periods').select('*').order('start_date'));
  S.sch = await q(sb.from('schedules').select('*'));
  S.asg = await q(sb.from('assignments').select('*'));
  if (!S.pid || !per()) S.pid = (S.periods.find(p => p.status == 'active') || S.periods.find(p => p.status == 'planned') || S.periods.at(-1))?.id;
}

/* ---------- 메뉴 ---------- */
function views() {
  const v = {};
  const hasAI = S.periods.some(p => p.ai_enabled);
  v.me = { t: '본인', s: S.me.name, tabs: [['home', '홈'], ['goal', '목표수립'], ['self', '본인평가'], ...(hasAI ? [['ai', 'AI 성과 사례']] : []), ['fb', '평가 결과 · 피드백'], ['pw', '내 정보']] };
  if (S.asg.some(a => a.ev1 == S.me.id)) v.r1 = { t: '1차 평가자', s: '부서장', tabs: [['agree', '목표 합의'], ['eval', '항목별 평가'], ...(hasAI ? [['ai', 'AI 사례 확인']] : [])] };
  if (S.asg.some(a => a.ev2 == S.me.id)) v.r2 = { t: '2차 평가자', s: '임원', tabs: [['eval', '항목별 평가']] };
  if (isHR()) v.hr = { t: 'HR', s: ROLEN[S.role], tabs: [['prog', '진행 현황'], ['ai', 'AI 가점 검증'], ['adj', '등급 조정 · 마감'], ['cmp', '평가 분포 비교'], ['report', '종합 결과'], ['annual', '연간 인사고과']] };
  else if (S.role == 'viewer') v.hr = { t: '결과 열람', s: ROLEN.viewer, tabs: [['report', '종합 결과'], ['cmp', '평가 분포 비교'], ['annual', '연간 인사고과']] };
  if (isHR()) v.adm = { t: '관리자', s: '평가 운영', tabs: [['map', '평가자 지정'], ['sch', '회차 · 일정'], ['emp', '직원 · 계정'], ['goals', '목표 일괄 등록'], ...(S.role == 'super' ? [['auth', '권한 관리']] : []), ['log', '변경 기록']] };
  return v;
}
const NEEDP = { me: ['goal', 'self', 'ai', 'fb'], r1: ['agree', 'eval', 'ai'], r2: ['eval'], hr: ['prog', 'ai', 'adj', 'cmp', 'report'], adm: ['map', 'goals'] };

async function render() {
  const vs = views(), v = vs[S.view];
  $('#roles').innerHTML = Object.entries(vs).map(([k, x]) => `<button class="${k == S.view ? 'on' : ''}" data-act="role" data-k="${k}">${esc(x.t)}<small>${esc(x.s)}</small></button>`).join('');
  const needP = (NEEDP[S.view] || []).includes(S.tab);
  let popts = S.periods;
  if (S.view == 'me' && S.tab == 'ai' || S.view == 'r1' && S.tab == 'ai' || S.view == 'hr' && S.tab == 'ai') popts = S.periods.filter(p => p.ai_enabled);
  if (needP && !popts.some(p => p.id == S.pid) && popts.length) S.pid = (popts.find(p => p.status == 'active') || popts[0]).id;
  $('#subs').innerHTML = v.tabs.map(([k, t]) => `<button class="${k == S.tab ? 'on' : ''}" data-act="tab" data-k="${k}">${esc(t)}</button>`).join('') +
    (needP ? `<span class="per"><label for="perSel" class="mini" style="margin:0">회차</label>${sel('perSel', popts.map(p => [p.id, `${p.label} · ${PST[p.status][0]}`]), S.pid, 'data-act="per"')}</span>` : '');
  $('#ttl').textContent = v.tabs.find(t => t[0] == S.tab)?.[1] || '인사평가';
  $('#sub').textContent = per() && needP ? per().label : 'FY27 Performance Review';
  $('#who').textContent = `${S.me.name} · ${S.me.grp || ''} ${S.me.team ? '· ' + S.me.team : ''}`;
  location.hash = `${S.view}-${S.tab}`;
  const el = $('#view'); el.innerHTML = '<p class="mut">불러오는 중…</p>';
  try { el.innerHTML = await VIEW[S.view][S.tab](); } catch (e) { console.error(e); el.innerHTML = `<div class="note">화면을 불러오지 못했습니다: ${esc(cleanErr(e))}</div>`; }
  AFTER[S.view + '.' + S.tab]?.();
}

/* ---------- 공통 조각 ---------- */
function timeline(pid) {
  const list = Object.keys(KIND).map(k => schOf(pid, k)).filter(Boolean);
  if (!list.length) return '<p class="mut">등록된 일정이 없습니다.</p>';
  const t = today();
  return `<table class="stack"><thead><tr><th>단계</th><th>기간</th><th>상태</th></tr></thead><tbody>${list.map(x => {
    const st = t < x.start_date ? ['up', '예정'] : t > x.end_date ? ['end', '마감'] : ['on', `진행 중 · D-${Math.round((new Date(x.end_date) - new Date(t)) / 864e5)}`];
    return `<tr><td><b>${esc(x.title)}</b></td><td class="tld">${fd(x.start_date)} ~ ${fd(x.end_date)}</td><td><span class="st ${st[0]}">${st[1]}</span></td></tr>`;
  }).join('')}</tbody></table>`;
}
async function evidenceOf(pid, eid) { return q(sb.from('evidence').select('*').eq('period_id', pid).eq('employee_id', eid).order('created_at')); }
function fileBox(ref, files, editable, pid) {
  const fs = files.filter(f => f.ref == ref);
  const full = fs.length >= FMAX;
  return `<div class="lbl">증빙 파일 <span class="tag ${full ? 'warn' : ''}">${fs.length}/${FMAX}개</span></div>
  ${editable ? `<input type="file" multiple data-act="upload" data-ref="${esc(ref)}" data-p="${esc(pid)}" ${full ? 'disabled' : ''}>` : ''}
  <div class="fl">${fs.map(f => `<span class="tag"><a href="#" data-act="dl" data-path="${esc(f.path)}">${esc(f.name)}</a>${editable ? `<button type="button" data-act="rmfile" data-id="${f.id}" data-path="${esc(f.path)}" aria-label="${esc(f.name)} 삭제">×</button>` : ''}</span>`).join('') || (editable ? '' : '<span class="mini">없음</span>')}</div>`;
}
function scoreBtns(name, v, dis) {
  return `<div class="scores" role="group" aria-label="점수">${[5, 4, 3, 2, 1].map(s => `<button type="button" class="${v == s ? 'on' : ''} ${s <= 2 ? 'lo' : ''}" data-act="score" data-n="${name}" data-s="${s}" ${dis ? 'disabled' : ''} aria-pressed="${v == s}">${s}<small>${SL[s]}</small></button>`).join('')}</div>`;
}
const emptyBox = m => `<div class="empty">${m}</div>`;
const pick = (list, key, cur) => `<div class="list">${list.map(x => `<button class="${x.id == cur ? 'on' : ''}" data-act="pick" data-k="${key}" data-id="${x.id}"><span>${esc(x.nm)}<small>${esc(x.sub || '')}</small></span>${x.tag || ''}</button>`).join('')}</div>`;

/* =================================================================
   본인
   ================================================================= */
const VIEW = { me: {}, r1: {}, r2: {}, hr: {}, adm: {} };
const AFTER = {};

VIEW.me.home = async () => {
  const mine = S.periods.filter(p => myAsg(p.id));
  const sheets = await q(sb.from('goal_sheets').select('period_id,status').eq('employee_id', S.me.id));
  const revs = await q(sb.from('reviews').select('period_id,status').eq('employee_id', S.me.id).eq('stage', 'self'));
  const cards = mine.filter(p => p.status != 'closed').map(p => {
    const a = myAsg(p.id), gs = sheets.find(x => x.period_id == p.id)?.status || 'none', rs = revs.find(x => x.period_id == p.id)?.status || 'none';
    return `<div class="card"><div class="row sp"><h3>${esc(p.label)}</h3>${tag(PST, p.status)}</div>
      <p class="mut">1차 평가자 ${esc(empName(a.ev1))}${a.ev2 ? ` · 2차 평가자 ${esc(empName(a.ev2))}` : ''}</p>
      <div class="row">${a.do_goal ? `목표 ${tag(GST, gs)}` : ''} ${a.do_eval ? `본인평가 ${tag(SST, rs)}` : '<span class="tag">이번 회차 평가 제외</span>'}</div>
      <div class="lbl">일정</div>${timeline(p.id)}</div>`;
  });
  const r1n = S.asg.filter(a => a.ev1 == S.me.id && a.period_id == S.pid).length, r2n = S.asg.filter(a => a.ev2 == S.me.id && a.period_id == S.pid).length;
  return `${S.mustChange ? '<div class="note">임시 비밀번호로 로그인했습니다. <b>내 정보</b>에서 새 비밀번호로 바꿔 주세요.</div>' : ''}
  <div class="kpis"><div><b>${mine.filter(p => p.status != 'closed').length}</b><span>진행·예정 회차</span></div><div><b>${r1n}</b><span>내가 1차 평가할 인원</span></div><div><b>${r2n}</b><span>내가 2차 평가할 인원</span></div></div>
  ${cards.join('') || emptyBox('진행 중인 평가가 없습니다.')}`;
};

/* ----- 목표수립 ----- */
VIEW.me.goal = async () => {
  const p = per(), a = myAsg(p.id);
  if (!a || !a.do_goal) return emptyBox(`${esc(p.label)} 목표수립 대상이 아닙니다.`);
  const sh = (await q(sb.from('goal_sheets').select('*').eq('period_id', p.id).eq('employee_id', S.me.id)))[0];
  if (!sh) return `<div class="card"><h3>${esc(p.label)} 목표수립</h3><p class="mut">목표는 3개 이상, 가중치 합 100%, 목표치는 수치로 적습니다. 1차 평가자(${esc(empName(a.ev1))})가 확정하면 본인평가 대상이 됩니다.</p>
    ${editableP(p) ? '<button class="pri" data-act="goalStart">목표 작성 시작</button>' : '<p class="mut">마감된 회차입니다.</p>'}</div>`;
  const goals = await q(sb.from('goals').select('*').eq('period_id', p.id).eq('employee_id', S.me.id).order('seq'));
  const ed = editableP(p) && ['draft', 'rej'].includes(sh.status);
  const dis = ed ? '' : 'disabled';
  S.sel.goalRows = goals.length ? goals.map(g => ({ ...g })) : [1, 2, 3].map(i => ({ seq: i, title: '', kpi: '', target: '', weight: 0, plan: '' }));
  return `<div class="grid"><div>
   ${sh.status == 'rej' ? `<div class="note"><b>반려됨</b> · ${esc(sh.reject_reason || '')}</div>` : ''}
   <div class="card"><div class="row sp"><h3>MBO 목표</h3>${tag(GST, sh.status)}</div>
    <div class="gl h"><span>목표명 · 실행 계획</span><span>성과지표</span><span>목표치</span><span>가중치(%)</span><span></span></div>
    <div id="gRows">${goalRowsHtml(S.sel.goalRows, dis)}</div>
    ${ed ? '<button class="sm" data-act="goalAdd" style="margin-top:10px">+ 목표 추가</button>' : ''}
    <label>종합의견 <textarea id="gOp" ${dis} placeholder="이번 분기 목표의 방향과 조직 목표와의 연결을 적어 주세요">${esc(sh.opinion)}</textarea></label>
   </div>
   ${p.ai_enabled ? `<div class="card ai"><div class="row sp"><h3>자율 AI 과제 (선택)</h3><span class="tag ac">가중치 밖 · 가점제</span></div>
    <p class="mut">AI로 만들 성과를 미리 적어 두면 분기 말 'AI 성과 사례'로 제출할 때 도움이 됩니다. 점수 가중치에는 들어가지 않습니다.</p>
    <label class="ck"><input type="checkbox" id="aiOn" ${sh.ai_on ? 'checked' : ''} ${dis}> 이번 분기 자율 AI 과제를 세웁니다</label>
    <div class="two"><label>주제 ${sel('aiTopic', [['', '선택'], ...TOPIC], sh.ai_topic, dis)}</label><label>목표 가점 ${sel('aiPt', [['', '선택'], ...[1, 3, 5].map(x => [x, PTL[x]])], sh.ai_pt, dis)}</label></div>
    <label>과제명 <input id="aiTitle" value="${esc(sh.ai_title)}" ${dis}></label>
    <label>성과지표 <input id="aiKpi" value="${esc(sh.ai_kpi)}" ${dis} placeholder="예: 주간 리포트 작성 시간"></label>
    <label>계획 <textarea id="aiPlan" ${dis}>${esc(sh.ai_plan)}</textarea></label></div>` : ''}
  </div><aside class="side"><div class="card"><h3>제출 전 확인</h3><div id="gChk"></div>
    ${ed ? '<div class="row" style="margin-top:12px"><button data-act="goalSave">임시 저장</button><button class="pri" data-act="goalReq">합의요청</button></div>' : `<p class="mut">${sh.status == 'req' ? `1차 평가자(${esc(empName(a.ev1))})의 확인을 기다리고 있습니다.` : sh.status == 'ok' ? '확정된 목표입니다.' : '수정할 수 없는 상태입니다.'}</p>`}
    <div class="lbl">일정</div>${timeline(p.id)}</div></aside></div>`;
};
function goalRowsHtml(rows, dis) {
  return rows.map((g, i) => `<div class="gl" data-i="${i}" data-id="${g.id || ''}">
    <div><input data-f="title" value="${esc(g.title)}" placeholder="목표명" ${dis} aria-label="목표 ${i + 1} 목표명"><textarea data-f="plan" placeholder="실행 계획" ${dis} style="margin-top:6px" aria-label="목표 ${i + 1} 실행 계획">${esc(g.plan)}</textarea></div>
    <input data-f="kpi" value="${esc(g.kpi)}" placeholder="성과지표" ${dis} aria-label="목표 ${i + 1} 성과지표">
    <input data-f="target" value="${esc(g.target)}" placeholder="예: 30억" ${dis} aria-label="목표 ${i + 1} 목표치">
    <input data-f="weight" type="number" min="0" max="100" step="5" value="${g.weight || ''}" ${dis} aria-label="목표 ${i + 1} 가중치">
    ${dis ? '<span></span>' : `<button class="x ghost" data-act="goalDel" data-i="${i}" aria-label="목표 ${i + 1} 삭제">×</button>`}</div>`).join('');
}
function readGoalRows() {
  return $$('#gRows .gl').map((r, i) => {
    const o = { id: r.dataset.id || null, seq: i + 1 };
    r.querySelectorAll('[data-f]').forEach(e => o[e.dataset.f] = e.dataset.f == 'weight' ? (parseInt(e.value) || 0) : e.value.trim());
    return o;
  });
}
function goalChecks() {
  const rows = readGoalRows(), sum = rows.reduce((a, x) => a + x.weight, 0);
  const c = [[rows.length >= 3, `목표 3개 이상 (현재 ${rows.length}개)`, 1], [sum == 100, `가중치 합 100% (현재 ${sum}%)`, 1],
    [rows.every(x => x.title && x.kpi), '모든 목표에 목표명과 성과지표', 1], [rows.every(x => /\d/.test(x.target)), '모든 목표치에 수치 포함', 1],
    [!!val('gOp')?.trim(), '종합의견 작성', 1], [rows.every(x => x.weight >= 10), '목표별 가중치 10% 이상', 0]];
  if (val('aiOn')) c.push([!!(val('aiTopic') && val('aiTitle').trim() && val('aiKpi').trim()), '자율 AI 과제: 주제·과제명·성과지표', 1]);
  return c;
}
const chkHtml = c => `<ul class="chk">${c.map(([ok, t, req]) => `<li class="${ok ? 'y' : req ? 'n' : 'w'}"><b>${ok ? '✓' : req ? '✕' : '!'}</b><span>${esc(t)}${req ? '' : ' <span class="mut">(권장)</span>'}</span></li>`).join('')}</ul>`;
AFTER['me.goal'] = () => { const f = () => { if ($('#gChk')) $('#gChk').innerHTML = chkHtml(goalChecks()); }; f(); $('#view').oninput = f; $('#view').onchange = f; };
async function goalSave(req) {
  const p = per(), rows = readGoalRows();
  return run(async () => {
    const sheet = { opinion: val('gOp') || '' };
    if (p.ai_enabled) Object.assign(sheet, { ai_on: !!val('aiOn'), ai_topic: val('aiTopic') || null, ai_title: val('aiTitle'), ai_kpi: val('aiKpi'), ai_pt: val('aiPt') ? +val('aiPt') : null, ai_plan: val('aiPlan') });
    await q(sb.from('goal_sheets').update(sheet).eq('period_id', p.id).eq('employee_id', S.me.id));
    const old = await q(sb.from('goals').select('id').eq('period_id', p.id).eq('employee_id', S.me.id));
    const keep = rows.filter(r => r.id).map(r => r.id);
    const del = old.map(o => o.id).filter(id => !keep.includes(id));
    if (del.length) await q(sb.from('goals').delete().in('id', del));
    for (const r of rows) {
      const body = { seq: r.seq, title: r.title, kpi: r.kpi, target: r.target, weight: r.weight, plan: r.plan };
      if (r.id) await q(sb.from('goals').update(body).eq('id', r.id));
      else await q(sb.from('goals').insert({ ...body, period_id: p.id, employee_id: S.me.id }));
    }
    if (req) await q(sb.from('goal_sheets').update({ status: 'req' }).eq('period_id', p.id).eq('employee_id', S.me.id));
  }, req ? '합의요청했습니다' : '저장했습니다').then(ok => ok && render());
}

/* ----- 본인평가 ----- */
VIEW.me.self = async () => {
  const p = per(), a = myAsg(p.id);
  if (!a || !a.do_eval) return emptyBox(`${esc(p.label)} 평가 대상이 아닙니다.`);
  const sh = (await q(sb.from('goal_sheets').select('status').eq('period_id', p.id).eq('employee_id', S.me.id)))[0];
  if (sh?.status != 'ok') return emptyBox(`목표가 확정되어야 본인평가를 작성할 수 있습니다. 현재 목표 상태: ${tag(GST, sh?.status || 'none')}<br><br><button data-act="tab" data-k="goal">목표수립으로 가기</button>`);
  const goals = await q(sb.from('goals').select('*').eq('period_id', p.id).eq('employee_id', S.me.id).order('seq'));
  const sc = await q(sb.from('item_scores').select('*').eq('stage', 'self').in('goal_id', goals.map(g => g.id)));
  const rv = (await q(sb.from('reviews').select('*').eq('period_id', p.id).eq('employee_id', S.me.id).eq('stage', 'self')))[0];
  const files = await evidenceOf(p.id, S.me.id);
  const ed = editableP(p) && rv?.status != 'sub', dis = ed ? '' : 'disabled';
  S.sel.selfGoals = goals;
  const avg = wavg(goals, g => sc.find(s => s.goal_id == g.id)?.score);
  return `<div class="grid"><div>
   ${rv?.status == 'sub' ? `<div class="note">본인평가를 제출했습니다 (${fd(rv.submitted_at?.slice(0, 10))}). 수정이 필요하면 HR에 요청하세요.</div>` : ''}
   ${goals.map((g, i) => { const s = sc.find(x => x.goal_id == g.id) || {}; return `<div class="card item it" data-gid="${g.id}" data-score="${s.score || ''}">
     <div class="row sp"><h3>${i + 1}. ${esc(g.title)}</h3><span class="tag">가중치 ${g.weight}%</span></div>
     <p class="mut">성과지표 ${esc(g.kpi)} · 목표치 ${esc(g.target)}</p>
     ${scoreBtns(g.id, s.score, !ed)}
     <label class="ach">달성 현황 (3~5점, 수치 포함 권장)<textarea data-f="achievement" ${dis}>${esc(s.achievement)}</textarea></label>
     <label class="pln req">원인 · 개선 계획 (2점 이하 필수)<textarea data-f="plan" ${dis}>${esc(s.plan)}</textarea></label>
     ${fileBox(g.id, files, ed, p.id)}</div>`; }).join('')}
  </div><aside class="side"><div class="card"><h3>본인평가</h3>${tag(SST, rv?.status || 'none')}
    <div class="big" id="selfAvg" style="margin-top:10px">${n1(avg)}</div><p class="mut">환산 가중평균 (참고용)</p>
    <div id="sChk"></div>
    ${ed ? '<div class="row"><button data-act="selfSave">임시 저장</button><button class="pri" data-act="selfSub">제출</button></div>' : ''}
    <div class="lbl">일정</div>${timeline(p.id)}</div></aside></div>`;
};
function selfChecks() {
  const its = $$('.it');
  return [[its.every(e => e.dataset.score), '모든 항목 점수 입력', 1],
    [its.every(e => !(+e.dataset.score >= 3) || e.querySelector('[data-f=achievement]').value.trim().length >= 10), '3~5점 항목: 달성 현황 (10자 이상)', 1],
    [its.every(e => !(+e.dataset.score) || +e.dataset.score > 2 || e.querySelector('[data-f=plan]').value.trim().length >= 10), '2점 이하 항목: 원인·개선 계획 (10자 이상)', 1],
    [its.every(e => !(+e.dataset.score >= 3) || /\d/.test(e.querySelector('[data-f=achievement]').value)), '달성 현황에 수치 포함', 0]];
}
AFTER['me.self'] = () => { const f = () => { if (!$('#sChk')) return; $('#sChk').innerHTML = chkHtml(selfChecks()); const g = S.sel.selfGoals || []; $('#selfAvg').textContent = n1(wavg(g, x => +document.querySelector(`.it[data-gid="${x.id}"]`)?.dataset.score || 0)); }; f(); $('#view').oninput = f; S.sel.onScore = f; };
async function selfSave(sub) {
  const p = per();
  return run(async () => {
    const rows = $$('.it').map(e => ({ goal_id: e.dataset.gid, stage: 'self', score: +e.dataset.score || null, achievement: e.querySelector('[data-f=achievement]').value, plan: e.querySelector('[data-f=plan]').value }));
    await q(sb.from('item_scores').upsert(rows, { onConflict: 'goal_id,stage' }));
    await q(sb.from('reviews').upsert({ period_id: p.id, employee_id: S.me.id, stage: 'self' }, { onConflict: 'period_id,employee_id,stage', ignoreDuplicates: true }));
    if (sub) await q(sb.from('reviews').update({ status: 'sub' }).eq('period_id', p.id).eq('employee_id', S.me.id).eq('stage', 'self'));
  }, sub ? '본인평가를 제출했습니다' : '저장했습니다').then(ok => ok && render());
}

/* ----- AI 성과 사례 ----- */
VIEW.me.ai = async () => {
  const p = per(), a = myAsg(p.id);
  if (!p.ai_enabled) return emptyBox('이 회차는 AI 성과 가점을 받지 않습니다.');
  if (!a || !a.do_eval) return emptyBox('이번 회차 평가 대상이 아닙니다.');
  const c = (await q(sb.from('ai_claims').select('*').eq('period_id', p.id).eq('employee_id', S.me.id)))[0];
  if (!c) return `<div class="card ai"><h3>AI 성과 사례 (${esc(p.label)})</h3><p class="mut">AI로 업무를 바꾼 결과를 보여주시면 분기 평가에 최대 +5점이 더해집니다. 분기당 1건, 결과물 링크 또는 증빙 파일과 전후 수치가 필요합니다. 제출하지 않아도 감점은 없습니다.</p>
    ${editableP(p) ? '<button class="pri" data-act="aiStart">사례 작성 시작</button>' : ''}</div>`;
  const files = await evidenceOf(p.id, S.me.id);
  const ed = editableP(p) && c.status != 'sub', dis = ed ? '' : 'disabled';
  const inp = (id, l, v, ph = '') => `<label>${l}<input id="${id}" value="${esc(v)}" ${dis} placeholder="${esc(ph)}"></label>`;
  return `<div class="grid"><div>
  ${c.status == 'sub' ? '<div class="note">제출한 사례입니다. 1차 평가자 확인 → HR 검증 → (+5는 대표이사 승인) 순서로 판정합니다. 판정 결과는 공개되지 않습니다.</div>' : ''}
  <div class="card ai"><h3>1. 기본 정보</h3><div class="two"><label>주제 ${sel('aTopic', [['', '선택'], ...TOPIC], c.topic, dis)}</label><label>신청 가점 ${sel('aPt', [['', '선택'], ...[1, 3, 5].map(x => [x, PTL[x]])], c.claim_pt, dis)}</label></div></div>
  <div class="card ai"><h3>2. 사례 내용</h3>${inp('aTask', '업무명', c.task, 'AI를 적용한 업무를 한 줄로')}${inp('aTools', '사용 도구·방법', c.tools)}${inp('aTerm', '적용 기간', c.term, '예: 2027.01.06 ~ 03.27')}</div>
  <div class="card ai"><h3>3. 전후 비교</h3>${inp('aKpi', '측정 지표', c.kpi, '예: 월간 리포트 작성 시간')}<div class="two">${inp('aBefore', '적용 전', c.before_v, '예: 월 6시간')}${inp('aAfter', '적용 후', c.after_v, '예: 월 1시간')}</div>
    ${inp('aSrc', '측정 방법·출처', c.source, 'ERP · POS · 재무 · JADE · 시스템 기록 등')}${inp('aSpread', '사용자·확산 범위 (+3 이상 필수)', c.spread, '사용 중인 사람(3명 이상) 또는 부서(2개 이상)')}</div>
  <div class="card ai"><h3>4. 효과 금액 (+5 필수)</h3><label>효과 유형 ${sel('aEff', [['', '선택'], ...EFFECT], c.effect_type, dis)}</label>${inp('aAmt', '계산식과 금액', c.amount_calc, '예: 외주 촬영 4회 × 300만 원 = 1,200만 원 절감')}${inp('aCo', '공동 기여자·비율', c.contributors, '예: 홍길동 60% · 김철수 40%')}</div>
  <div class="card ai"><h3>5. 증빙</h3>${inp('aLink', '결과물 링크', c.link, 'https://')}${fileBox('ai', files, ed, p.id)}
    <label class="ck" style="margin-top:14px"><input type="checkbox" id="aSec" ${c.security_ok ? 'checked' : ''} ${dis}> 개인정보·대외비 자료를 승인되지 않은 AI 도구에 입력하지 않았습니다</label></div>
  </div><aside class="side"><div class="card"><h3>AI 성과 사례</h3>${tag(SST, c.status)}<div id="aChk"></div>
  ${ed ? '<div class="row"><button data-act="aiSave">임시 저장</button><button class="pri" data-act="aiSub">제출</button></div>' : ''}
  <div class="lbl">일정</div>${timeline(p.id)}</div></aside></div>`;
};
function aiChecks() {
  const pt = +val('aPt') || 0, hasFile = $$('.fl a[data-path*="/ai/"]').length > 0;
  return [[!!(val('aTopic') && pt && val('aTask').trim()), '주제·신청 가점·업무명', 1], [!!(val('aKpi').trim() && val('aBefore').trim() && val('aAfter').trim()), '측정 지표와 적용 전→후 수치', 1],
    [!!val('aSrc').trim(), '측정 방법·데이터 출처', 1], [/^https?:\/\//.test(val('aLink').trim()) || hasFile, '결과물 링크 또는 증빙 파일', 1],
    [pt < 3 || !!val('aSpread').trim(), '사용자·확산 범위 (+3 이상)', 1], [pt < 5 || !!val('aAmt').trim(), '효과 금액 계산식 (+5)', 1], [!!val('aSec'), '보안 확인', 1]];
}
AFTER['me.ai'] = () => { const f = () => { if ($('#aChk')) $('#aChk').innerHTML = chkHtml(aiChecks()); }; f(); $('#view').oninput = f; $('#view').onchange = f; };
async function aiSave(sub) {
  const p = per();
  const body = { topic: val('aTopic') || null, claim_pt: val('aPt') ? +val('aPt') : null, task: val('aTask'), tools: val('aTools'), term: val('aTerm'), kpi: val('aKpi'), before_v: val('aBefore'), after_v: val('aAfter'), source: val('aSrc'), spread: val('aSpread'), effect_type: val('aEff') || null, amount_calc: val('aAmt'), contributors: val('aCo'), link: val('aLink').trim(), security_ok: !!val('aSec') };
  return run(async () => {
    await q(sb.from('ai_claims').update(body).eq('period_id', p.id).eq('employee_id', S.me.id));
    if (sub) await q(sb.from('ai_claims').update({ status: 'sub' }).eq('period_id', p.id).eq('employee_id', S.me.id));
  }, sub ? '사례를 제출했습니다' : '저장했습니다').then(ok => ok && render());
}

/* ----- 피드백 ----- */
VIEW.me.fb = async () => {
  const p = per(), a = myAsg(p.id);
  if (!a || !a.do_eval) return emptyBox('이번 회차 평가 대상이 아닙니다.');
  const fb = await q(sb.rpc('my_feedback', { p: p.id }));
  Object.assign(p, (await q(sb.from('periods').select('results_open').eq('id', p.id)))[0]);
  const open = p.results_open && p.results_open <= today();
  return `<div class="card"><h3>${esc(p.label)} 평가 결과 · 피드백</h3>
   <p class="mut">평가자의 점수와 등급은 공개하지 않고, 결과 공개일부터 종합의견(피드백)만 보여 드립니다.${p.results_open ? ` 결과 공개일: ${fd(p.results_open)}` : ' 결과 공개일이 아직 정해지지 않았습니다.'}</p></div>
   ${!open ? emptyBox('아직 결과 공개 전입니다.') : fb.length ? fb.map(f => `<div class="card item"><div class="row sp"><h3>${f.stage == 'r1' ? '1차' : '2차'} 평가자 의견</h3><span class="mut">${esc(f.rater_name)}</span></div>
     <p class="fbq">${esc(f.overall)}</p>${f.dev_feedback ? `<div class="lbl">성장을 위한 피드백</div><p class="fbq">${esc(f.dev_feedback)}</p>` : ''}</div>`).join('') : emptyBox('공개된 의견이 없습니다.')}`;
};

/* ----- 내 정보 ----- */
VIEW.me.pw = async () => {
  const a = myAsg(S.pid);
  return `<div class="grid"><div class="card"><h3>내 정보</h3><dl class="kv" style="margin-top:12px">
    <dt>이름</dt><dd>${esc(S.me.name)} ${S.me.name_en ? `(${esc(S.me.name_en)})` : ''}</dd><dt>이메일</dt><dd>${esc(S.me.email)}</dd>
    <dt>소속</dt><dd>${esc([S.me.grp, S.me.team, S.me.job].filter(Boolean).join(' · '))}</dd><dt>직급</dt><dd>${esc(S.me.rank || '')}</dd>
    ${a ? `<dt>평가자 (${esc(per()?.label || '')})</dt><dd>1차 ${esc(empName(a.ev1))}${a.ev2 ? ` · 2차 ${esc(empName(a.ev2))}` : ''}</dd>` : ''}
    <dt>시스템 권한</dt><dd>${S.role ? ROLEN[S.role] : '직원'}</dd></dl>
    <p class="mini" style="margin-top:12px">소속·평가자가 다르면 HR팀에 알려 주세요.</p></div>
   <div class="card"><h3>비밀번호 바꾸기</h3>${S.mustChange ? '<div class="note">임시 비밀번호입니다. 새 비밀번호로 바꿔 주세요.</div>' : ''}
    <label>새 비밀번호 (10자 이상)<input id="pw1" type="password" autocomplete="new-password"></label>
    <label>새 비밀번호 확인<input id="pw2" type="password" autocomplete="new-password"></label>
    <button class="pri" data-act="pwChange" style="margin-top:14px">비밀번호 바꾸기</button></div></div>`;
};

/* =================================================================
   1차·2차 평가자
   ================================================================= */
VIEW.r1.agree = async () => {
  const p = per(), list = reports(p.id, 'ev1').filter(a => a.do_goal);
  if (!list.length) return emptyBox('이 회차에 목표를 확인할 팀원이 없습니다.');
  const sheets = await q(sb.from('goal_sheets').select('*').eq('period_id', p.id).in('employee_id', list.map(a => a.employee_id)));
  const cur = S.sel.agree && list.some(a => a.employee_id == S.sel.agree) ? S.sel.agree : list[0].employee_id; S.sel.agree = cur;
  const sh = sheets.find(s => s.employee_id == cur);
  const goals = sh ? await q(sb.from('goals').select('*').eq('period_id', p.id).eq('employee_id', cur).order('seq')) : [];
  const waiting = sheets.filter(s => s.status == 'req').length;
  return `<div class="kpis"><div><b>${list.length}</b><span>대상 팀원</span></div><div><b>${waiting}</b><span>합의요청 대기</span></div><div><b>${sheets.filter(s => s.status == 'ok').length}</b><span>확정</span></div></div>
  <div class="grid2"><div>${pick(list.map(a => ({ id: a.employee_id, nm: empName(a.employee_id), sub: S.emp[a.employee_id]?.team, tag: tag(GST, sheets.find(s => s.employee_id == a.employee_id)?.status || 'none') })), 'agree', cur)}</div>
  <div>${!sh ? emptyBox('아직 목표를 작성하지 않았습니다.') : `<div class="card"><div class="row sp"><h3>${esc(empName(cur))} · ${esc(p.label)} 목표</h3>${tag(GST, sh.status)}</div>
    <div class="scroll"><table class="stack"><thead><tr><th>#</th><th>목표명</th><th>성과지표</th><th>목표치</th><th>가중치</th></tr></thead><tbody>
    ${goals.map((g, i) => `<tr><td>${i + 1}</td><td><b>${esc(g.title)}</b>${g.plan ? `<div class="mini">${esc(g.plan)}</div>` : ''}</td><td>${esc(g.kpi)}</td><td>${esc(g.target)}</td><td class="num">${g.weight}%</td></tr>`).join('')}
    </tbody></table></div><div class="lbl">종합의견</div><div class="ro">${esc(sh.opinion) || '–'}</div>
    ${sh.ai_on ? `<div class="lbl">자율 AI 과제</div><div class="ro">${esc(sh.ai_topic || '')} · ${esc(sh.ai_title || '')}\n성과지표: ${esc(sh.ai_kpi || '')} · 목표 가점 +${esc(sh.ai_pt || '')}\n${esc(sh.ai_plan || '')}</div>` : ''}
    ${sh.status == 'req' && editableP(p) ? `<label>반려 사유 (반려할 때만)<textarea id="rejR"></textarea></label><div class="row" style="margin-top:12px"><button class="pri" data-act="agreeOk">확정</button><button data-act="agreeRej">반려</button></div>` : ''}
    ${sh.status == 'rej' ? `<div class="lbl">반려 사유</div><div class="ro">${esc(sh.reject_reason)}</div>` : ''}</div>`}</div></div>`;
};

async function rateView(stage) {
  const p = per(), key = stage == 'r1' ? 'ev1' : 'ev2', list = reports(p.id, key).filter(a => a.do_eval);
  if (!list.length) return emptyBox(`이 회차에 ${stage == 'r1' ? '1차' : '2차'} 평가할 인원이 없습니다.`);
  const ids = list.map(a => a.employee_id);
  const revs = await q(sb.from('reviews').select('*').eq('period_id', p.id).in('employee_id', ids));
  const allGoals = await q(sb.from('goals').select('*').eq('period_id', p.id).in('employee_id', ids).order('seq'));
  const allSc = allGoals.length ? await q(sb.from('item_scores').select('*').in('goal_id', allGoals.map(g => g.id))) : [];
  const st = (e, s) => revs.find(r => r.employee_id == e && r.stage == s)?.status || 'none';
  const k = 'rate' + stage, cur = S.sel[k] && ids.includes(S.sel[k]) ? S.sel[k] : ids[0]; S.sel[k] = cur;
  const goals = allGoals.filter(g => g.employee_id == cur);
  const sc = (g, s) => allSc.find(x => x.goal_id == g.id && x.stage == s);
  const rv = revs.find(r => r.employee_id == cur && r.stage == stage);
  const prevOk = st(cur, stage == 'r1' ? 'self' : 'r1') == 'sub';
  const ed = editableP(p) && prevOk && rv?.status != 'sub', dis = ed ? '' : 'disabled';
  const files = await evidenceOf(p.id, cur);
  const ai = p.ai_enabled ? (await q(sb.from('ai_claims').select('*').eq('period_id', p.id).eq('employee_id', cur)))[0] : null;
  S.sel.rateGoals = goals; S.sel.rateStage = stage; S.sel.r1avg = wavg(goals, g => sc(g, 'r1')?.score);
  // 내 평가 분포
  const dist = {}; ids.forEach(e => { const gg = allGoals.filter(g => g.employee_id == e); const a = wavg(gg, g => sc(g, stage)?.score); if (a != null) dist[p2g(a)] = (dist[p2g(a)] || 0) + 1; });
  const nd = Object.values(dist).reduce((a, b) => a + b, 0), top = (dist.S || 0) + (dist['E+'] || 0);
  const a2 = list.find(a => a.employee_id == cur);
  return `<div class="grid2"><div>${pick(list.map(a => ({ id: a.employee_id, nm: empName(a.employee_id), sub: `${S.emp[a.employee_id]?.team || ''} · 본인 ${SST[st(a.employee_id, 'self')][0]}`, tag: tag(SST, st(a.employee_id, stage)) })), k, cur)}
    <div class="card"><h3>내 평가 분포</h3><div class="dl" style="margin-top:8px">${G8.map(g => `<span>${g}</span>`).join('')}</div><div class="dl mut">${G8.map(g => `<span>${dist[g] || 0}</span>`).join('')}</div>
    <p class="mini" style="margin-top:8px">회사 전체 S ${p.s_cap}명·E+ ${p.ep_cap}명 이하로 관리합니다. 내 평가에서 S·E+ ${top}명.</p></div></div>
  <div>${!prevOk ? `<div class="note">${stage == 'r1' ? '본인평가' : '1차 평가'} 제출 전입니다. 제출되면 평가할 수 있습니다.</div>` : ''}
   <div class="note">회사 전체 분기 결과 S는 ${p.s_cap}명 이하, E+는 ${p.ep_cap}명 이하, D는 ${p.d_cap}명 이하입니다(리더·AI 가점 포함). calibration은 HR과 대표이사가 진행합니다. 항목 점수는 평가자 판단 그대로 반영하고, 추천자가 많으면 HR calibration 회의에서 일부의 결과 등급만 한 칸 조정될 수 있습니다. 5점(S) 항목에는 목표를 넘은 수치를 근거로 적어 주세요. 참고: 모든 항목이 3점(보통·목표 충족)이면 결과는 G~G+입니다.</div>
   ${rv?.status == 'sub' ? '<div class="note">제출한 평가입니다. 수정이 필요하면 HR에 요청하세요.</div>' : ''}
   <div class="card"><div class="row sp"><h3>${esc(empName(cur))} <span class="mut" style="font-weight:500">${esc(S.emp[cur]?.job || '')} · ${esc(S.emp[cur]?.rank || '')}</span></h3>
    <span class="mini">1차 ${esc(empName(a2.ev1))}${a2.ev2 ? ` · 2차 ${esc(empName(a2.ev2))}` : ''}</span></div></div>
   ${goals.map((g, i) => { const s0 = sc(g, 'self') || {}, s1 = sc(g, 'r1') || {}, me = sc(g, stage) || {}; return `<div class="card item it2" data-gid="${g.id}" data-score="${me.score || ''}">
     <div class="row sp"><h3>${i + 1}. ${esc(g.title)}</h3><span class="tag">가중치 ${g.weight}%</span></div><p class="mut">성과지표 ${esc(g.kpi)} · 목표치 ${esc(g.target)}</p>
     <div class="pair"><div><div class="lbl">본인 ${s0.score ? `${s0.score}점 (${SL[s0.score]})` : '–'}</div><div class="ro">${esc(s0.score <= 2 ? s0.plan : s0.achievement) || '–'}</div></div>
     ${stage == 'r2' ? `<div><div class="lbl">1차 ${s1.score ? `${s1.score}점 (${SL[s1.score]})` : '–'}</div><div class="ro">${esc(s1.comment) || '–'}</div></div>` : ''}</div>
     ${fileBox(g.id, files, false, p.id)}
     <div class="lbl">${stage == 'r1' ? '1차' : '2차'} 평가 점수</div>${scoreBtns(g.id, me.score, !ed)}
     <label>항목 의견 (선택 · 5점이면 근거 필수)<textarea data-f="comment" ${dis} placeholder="5점(S)을 주면 목표를 넘은 수치를 적어 주세요">${esc(me.comment)}</textarea></label></div>`; }).join('') || emptyBox('목표가 없습니다.')}
   ${ai && ai.status == 'sub' ? `<div class="card ai"><h3>AI 성과 사례 (가점은 'AI 사례 확인'·HR에서 판정)</h3><p>${esc(ai.topic || '')} · ${esc(ai.task)} · 신청 +${ai.claim_pt}</p></div>` : ''}
   ${stage == 'r2' ? `<div class="card"><h3>1차 종합의견</h3><div class="ro">${esc(revs.find(r => r.employee_id == cur && r.stage == 'r1')?.overall) || '–'}</div></div>` : ''}
   <div class="card"><div class="row sp"><h3>종합</h3><span class="row"><span class="big" id="rAvg" style="font-size:40px">–</span><span id="rG"></span></span></div>
    ${stage == 'r2' ? `<p class="mini">1차 ${n1(S.sel.r1avg)}점 ${gb(p2g(S.sel.r1avg))}</p>` : ''}
    <label class="req">종합의견 (필수, 피평가자에게 공개됩니다)<textarea id="rOv" ${dis}>${esc(rv?.overall)}</textarea></label>
    <label>개발 필요 피드백 (G-·D 등급 또는 2점 이하 항목이 있으면 필수, 공개)<textarea id="rDev" ${dis}>${esc(rv?.dev_feedback)}</textarea></label>
    ${stage == 'r2' ? `<label>1차와 ${p.gap_steps}칸 이상 차이 날 때 사유<textarea id="rGap" ${dis}>${esc(rv?.gap_reason)}</textarea></label>` : ''}
    <div id="recBox" hidden><label class="req">S·E+ 추천 사유 (필수 · 20자 이상 · HR 회의 자료, 피평가자 비공개)<textarea id="rRec" ${dis}>${esc(rv?.recommend)}</textarea></label></div>
    ${ed ? `<div class="row" style="margin-top:12px"><button data-act="rateSave">임시 저장</button><button class="pri" data-act="rateSub">제출</button></div>` : ''}</div>
  </div></div>`;
}
VIEW.r1.eval = () => rateView('r1');
VIEW.r2.eval = () => rateView('r2');
const rateAfter = () => { const f = () => { const g = S.sel.rateGoals || []; const a = wavg(g, x => +document.querySelector(`.it2[data-gid="${x.id}"]`)?.dataset.score || 0); S.sel.rateGrade = p2g(a); if ($('#rAvg')) { $('#rAvg').textContent = n1(a); $('#rG').innerHTML = gb(p2g(a)); $('#recBox').hidden = !['S', 'E+'].includes(p2g(a)) && !val('rRec'); } }; f(); S.sel.onScore = f; };
AFTER['r1.eval'] = rateAfter; AFTER['r2.eval'] = rateAfter;
async function rateSave(sub) {
  const p = per(), stage = S.sel.rateStage, cur = S.sel['rate' + stage];
  return run(async () => {
    const rows = $$('.it2').map(e => ({ goal_id: e.dataset.gid, stage, score: +e.dataset.score || null, comment: e.querySelector('[data-f=comment]').value }));
    if (rows.length) await q(sb.from('item_scores').upsert(rows, { onConflict: 'goal_id,stage' }));
    const body = { period_id: p.id, employee_id: cur, stage, overall: val('rOv') || '', dev_feedback: val('rDev') || '', gap_reason: val('rGap') || '', recommend: val('rRec') || '' };
    await q(sb.from('reviews').upsert(body, { onConflict: 'period_id,employee_id,stage' }));
    if (sub) await q(sb.from('reviews').update({ status: 'sub' }).eq('period_id', p.id).eq('employee_id', cur).eq('stage', stage));
  }, sub ? '평가를 제출했습니다' : '저장했습니다').then(ok => ok && render());
}

VIEW.r1.ai = async () => {
  const p = per(), list = reports(p.id, 'ev1');
  const claims = await q(sb.from('ai_claims').select('*').eq('period_id', p.id).eq('status', 'sub').in('employee_id', list.map(a => a.employee_id)));
  if (!claims.length) return emptyBox('제출된 AI 성과 사례가 없습니다.');
  const revs = await q(sb.from('ai_reviews').select('*').eq('period_id', p.id).in('employee_id', claims.map(c => c.employee_id)));
  const cur = S.sel.r1ai && claims.some(c => c.employee_id == S.sel.r1ai) ? S.sel.r1ai : claims[0].employee_id; S.sel.r1ai = cur;
  const c = claims.find(x => x.employee_id == cur), r = revs.find(x => x.employee_id == cur) || {};
  const files = await evidenceOf(p.id, cur);
  const ed = editableP(p) && !r.hr_done;
  return `<div class="grid2"><div>${pick(claims.map(x => ({ id: x.employee_id, nm: empName(x.employee_id), sub: `신청 +${x.claim_pt}`, tag: revs.find(v => v.employee_id == x.employee_id)?.r1_check ? '<span class="tag ok">확인</span>' : '<span class="tag warn">대기</span>' })), 'r1ai', cur)}</div>
  <div>${claimCard(c, files)}<div class="card"><h3>1차 평가자 확인</h3>
   <div class="two"><label>사실 확인 ${sel('r1Chk', [['', '선택'], '적합', '보완 필요'], r.r1_check, ed ? '' : 'disabled')}</label><label>제안 가점 ${sel('r1Pt', [['', '선택'], [0, '0 (가점 없음)'], ...[1, 3, 5].map(x => [x, PTL[x]])], r.r1_pt, ed ? '' : 'disabled')}</label></div>
   <label>의견<textarea id="r1Cm" ${ed ? '' : 'disabled'}>${esc(r.r1_comment)}</textarea></label>
   ${ed ? '<button class="pri" data-act="r1aiSave" style="margin-top:12px">저장</button>' : '<p class="mut">HR이 확정한 사례입니다.</p>'}</div></div></div>`;
};
function claimCard(c, files) {
  return `<div class="card ai"><div class="row sp"><h3>${esc(empName(c.employee_id))} · ${esc(c.task)}</h3><span class="tag ac">신청 +${c.claim_pt}</span></div><dl class="kv" style="margin-top:10px">
  <dt>주제</dt><dd>${esc(c.topic)}</dd><dt>도구·방법</dt><dd>${esc(c.tools) || '–'}</dd><dt>기간</dt><dd>${esc(c.term) || '–'}</dd>
  <dt>측정 지표</dt><dd>${esc(c.kpi)}</dd><dt>전 → 후</dt><dd>${esc(c.before_v)} → ${esc(c.after_v)}</dd><dt>출처</dt><dd>${esc(c.source)}</dd>
  <dt>확산 범위</dt><dd>${esc(c.spread) || '–'}</dd><dt>효과 금액</dt><dd>${esc(c.effect_type || '')} ${esc(c.amount_calc) || '–'}</dd><dt>공동 기여</dt><dd>${esc(c.contributors) || '–'}</dd>
  <dt>링크</dt><dd>${/^https?:\/\//.test(c.link) ? `<a href="${esc(c.link)}" target="_blank" rel="noopener">${esc(c.link)}</a>` : '–'}</dd><dt>보안 확인</dt><dd>${c.security_ok ? '예' : '아니오'}</dd></dl>
  ${fileBox('ai', files, false, c.period_id)}</div>`;
}

/* =================================================================
   HR · 결과 열람
   ================================================================= */
async function results(pid) { return q(sb.rpc('period_results', { p: pid })); }
VIEW.hr.prog = async () => {
  const p = per(), R = await results(p.id), E = R.filter(r => r.do_eval);
  const cnt = (k, v) => E.filter(r => r[k] == v).length;
  return `<div class="kpis"><div><b>${E.length}</b><span>평가 대상</span></div><div><b>${E.filter(r => r.goal_status == 'ok').length}</b><span>목표 확정</span></div><div><b>${cnt('self_status', 'sub')}</b><span>본인평가 제출</span></div><div><b>${cnt('r1_status', 'sub')}</b><span>1차 제출</span></div><div><b>${E.filter(r => r.ev2).filter(r => r.r2_status == 'sub').length}/${E.filter(r => r.ev2).length}</b><span>2차 제출</span></div></div>
  <div class="card"><div class="lst-h"><h3>${esc(p.label)} 진행 현황</h3><span class="mini">제출된 단계를 되돌리면 해당 평가자가 다시 고칠 수 있습니다.</span></div><div class="scroll"><table class="stack"><thead><tr><th>이름</th><th>팀</th><th>1차</th><th>2차</th><th>목표</th><th>본인</th><th>1차 평가</th><th>2차 평가</th>${p.ai_enabled ? '<th>AI 사례</th>' : ''}<th>되돌리기</th></tr></thead><tbody>
  ${R.map(r => `<tr><td><b>${esc(r.name)}</b>${r.do_eval ? '' : ' <span class="tag">평가 제외</span>'}</td><td>${esc(r.team || '')}</td><td>${esc(empName(r.ev1))}</td><td>${esc(r.ev2 ? empName(r.ev2) : '–')}</td>
   <td>${tag(GST, r.goal_status)}</td><td>${tag(SST, r.self_status)}</td><td>${tag(SST, r.r1_status)}</td><td>${r.ev2 ? tag(SST, r.r2_status) : '–'}</td>${p.ai_enabled ? `<td>${r.ai_status == 'none' ? '–' : tag(SST, r.ai_status)}</td>` : ''}
   <td>${sel('rb_' + r.employee_id, [['', '선택'], ...(r.goal_status == 'req' || r.goal_status == 'ok' ? [['goal', '목표 → 작성중']] : []), ...(r.self_status == 'sub' ? [['self', '본인평가']] : []), ...(r.r1_status == 'sub' ? [['r1', '1차 평가']] : []), ...(r.r2_status == 'sub' ? [['r2', '2차 평가']] : []), ...(r.ai_status == 'sub' ? [['ai', 'AI 사례']] : [])], '', `data-act="rollback" data-e="${r.employee_id}" aria-label="${esc(r.name)} 되돌리기"`)}</td></tr>`).join('')}
  </tbody></table></div></div>`;
};

VIEW.hr.ai = async () => {
  const p = per();
  const claims = await q(sb.from('ai_claims').select('*').eq('period_id', p.id).eq('status', 'sub'));
  if (!claims.length) return emptyBox('제출된 AI 성과 사례가 없습니다.');
  const revs = await q(sb.from('ai_reviews').select('*').eq('period_id', p.id));
  const cur = S.sel.hrai && claims.some(c => c.employee_id == S.sel.hrai) ? S.sel.hrai : claims[0].employee_id; S.sel.hrai = cur;
  const c = claims.find(x => x.employee_id == cur), r = revs.find(x => x.employee_id == cur) || {};
  const files = await evidenceOf(p.id, cur);
  const n5 = revs.filter(v => v.hr_done && v.hr_pt == 5).length, nh = S.asg.filter(a => a.period_id == p.id && a.do_eval).length;
  const ed = editableP(p);
  return `<div class="kpis"><div><b>${claims.length}</b><span>제출 사례</span></div><div><b>${revs.filter(v => v.hr_done).length}</b><span>HR 확정</span></div><div><b>${n5}</b><span>+5 확정 (${nh ? Math.round(n5 / nh * 100) : 0}%)</span></div></div>
  <div class="grid2"><div>${pick(claims.map(x => { const v = revs.find(y => y.employee_id == x.employee_id) || {}; return { id: x.employee_id, nm: empName(x.employee_id), sub: `신청 +${x.claim_pt} · 1차 ${v.r1_pt ?? '–'}`, tag: v.hr_done ? `<span class="tag ok">+${v.hr_pt}${v.hr_pt == 5 && !v.ceo_ok ? ' 승인대기' : ''}</span>` : '<span class="tag warn">검증 대기</span>' }; }), 'hrai', cur)}</div>
  <div>${claimCard(c, files)}
   <div class="card"><h3>1차 평가자 확인</h3><p>${esc(r.r1_check || '미확인')} · 제안 ${r.r1_pt ?? '–'}</p><div class="ro">${esc(r.r1_comment) || '–'}</div></div>
   <div class="card"><h3>HR 검증</h3><div class="two"><label>확정 가점 ${sel('hPt', [['', '선택'], [0, '0 (가점 없음)'], ...[1, 3, 5].map(x => [x, PTL[x]])], r.hr_pt, ed ? '' : 'disabled')}</label><label>재환산 금액<input id="hAmt" value="${esc(r.hr_amount)}" ${ed ? '' : 'disabled'}></label></div>
    <label>출처 대조 결과 · 의견<textarea id="hCm" ${ed ? '' : 'disabled'}>${esc(r.hr_comment)}</textarea></label>
    <label class="ck" style="margin-top:12px"><input type="checkbox" id="hDone" ${r.hr_done ? 'checked' : ''} ${ed ? '' : 'disabled'}> 검증 완료 (확정)</label>
    <label class="ck"><input type="checkbox" id="hCeo" ${r.ceo_ok ? 'checked' : ''} ${ed ? '' : 'disabled'}> +5 대표이사 승인 받음 (+5는 승인이 있어야 반영)</label>
    ${ed ? '<button class="pri" data-act="hraiSave" style="margin-top:12px">저장</button>' : ''}</div></div></div>`;
};

function distBlock(R, key) {
  const d = {}; R.forEach(r => { if (r[key]) d[r[key]] = (d[r[key]] || 0) + 1; }); const mx = Math.max(1, ...Object.values(d));
  return `<div class="dist">${G8.map(g => `<div>${d[g] || 0}<i style="height:${(d[g] || 0) / mx * 100}%"></i></div>`).join('')}</div><div class="dl">${G8.map(g => `<span>${g}</span>`).join('')}</div>`;
}
VIEW.hr.adj = async () => {
  const all = await results(per().id), p = per(), R = all.filter(r => r.base != null);
  const hr = await q(sb.from('hr_results').select('*').eq('period_id', p.id));
  const total = all.filter(r => r.do_eval).length, ed = editableP(p);
  const recs = R.filter(r => ['S', 'E+'].includes(r.grade));
  const nS = R.filter(r => r.final_grade == 'S').length, nE = R.filter(r => r.final_grade == 'E+').length, nD = R.filter(r => r.final_grade == 'D').length, over = nS > p.s_cap || nE > p.ep_cap || nD > p.d_cap;
  const capTxt = `최종 S ${nS}/${p.s_cap}명 · E+ ${nE}/${p.ep_cap}명 · D ${nD}/${p.d_cap}명 (분기별 기준)`;
  const lock = r => !(ed && !r.locked);
  return `<div class="grid"><div>
   <div class="card"><div class="lst-h"><h3>S·E+ calibration</h3><span class="tag ${over ? 'bad' : 'ok'}">${capTxt}</span></div>
   <p class="mut">S 추천자 중 ${p.s_cap}명 이하, E+ 추천자 중 ${p.ep_cap}명 이하를 고르고 <b>적용</b>을 누르면, 선정되지 않은 추천자는 결과 등급만 한 칸 내려갑니다(S→E+, E+→E, 항목 점수는 그대로). 리더와 AI 가점으로 올라간 사람도 포함됩니다. 추천 사유는 피평가자에게 보이지 않습니다.</p>
   ${recs.length ? `<div class="scroll"><table class="stack"><thead><tr><th>선정</th><th>이름</th><th>팀</th><th>점수</th><th>등급</th><th>추천 사유</th></tr></thead><tbody>
   ${recs.map(r => `<tr><td><input type="checkbox" class="pk" data-e="${r.employee_id}" data-g="${r.grade}" ${r.picked ? 'checked' : ''} ${lock(r) ? 'disabled' : ''} aria-label="${esc(r.name)} 선정"></td><td><b>${esc(r.name)}</b>${r.same_as_r1 ? ' <span class="tag warn">1차와 동일</span>' : ''}</td><td>${esc(r.team || '')}</td><td class="num">${n1(r.points)}</td><td>${gb(r.grade)}</td><td style="min-width:260px;white-space:pre-wrap">${esc(r.recommend) || '<span class="mut">–</span>'}</td></tr>`).join('')}</tbody></table></div>
   ${ed ? `<div class="row" style="margin-top:12px"><span class="mini" id="pkN"></span><button class="pri" data-act="calib">calibration 적용</button></div>` : ''}` : emptyBox('결과가 S·E+인 추천자가 아직 없습니다.')}</div>
   <div class="card"><div class="lst-h"><h3>${esc(p.label)} 등급 조정</h3><span class="mini">최종 = 마지막 평가자 환산 점수 + AI 가점(100 상한) → 8단 등급, HR은 ±1칸까지 조정</span></div>
   ${R.length ? `<div class="scroll"><table class="stack"><thead><tr><th>이름</th><th>팀</th><th>본인</th><th>1차</th><th>2차</th><th>AI</th><th>점수</th><th>등급</th><th>조정</th><th>사유 구분</th><th>사유</th><th>최종</th></tr></thead><tbody>
   ${R.map(r => { const h = hr.find(x => x.employee_id == r.employee_id) || {}; return `<tr data-e="${r.employee_id}"><td><b>${esc(r.name)}</b></td><td>${esc(r.team || '')}</td><td class="num">${n1(r.self_avg)}</td><td class="num">${n1(r.r1_avg)}</td><td class="num">${r.ev2 ? n1(r.r2_avg) + (r.same_as_r1 ? '<br><span class="tag warn">1차와 동일</span>' : '') : '–'}</td><td class="num">${r.ai ? '+' + r.ai : '–'}</td><td class="num">${n1(r.points)}</td><td>${gb(r.grade)}</td>
     <td>${sel('adj_' + r.employee_id, [[1, '+1'], [0, '0'], [-1, '-1']], r.adj, lock(r) ? 'disabled' : '')}</td><td>${sel('cat_' + r.employee_id, [['', '–'], ...HRCAT], h.category, lock(r) ? 'disabled' : '')}</td>
     <td><input id="rs_${r.employee_id}" value="${esc(h.reason)}" ${lock(r) ? 'disabled' : ''} aria-label="${esc(r.name)} 사유"></td><td>${gb(r.final_grade)}</td></tr>`; }).join('')}</tbody></table></div>
     ${ed ? '<button class="pri" data-act="adjSave" style="margin-top:12px">조정 저장</button>' : ''}` : emptyBox('모든 단계가 끝난 인원이 아직 없습니다.')}</div></div>
   <aside class="side"><div class="card"><h3>최종 등급 분포</h3>${distBlock(R, 'final_grade')}<p class="mini">완료 ${R.length} / ${total}명</p><p class="${over ? 'err' : 'mini'}">${capTxt}${over ? ' · 기준 초과' : ''}</p></div>
   <div class="card"><h3>결과 공개 · 마감</h3><label>결과 공개일 (이날부터 직원에게 종합의견 공개)<input type="date" id="rOpen" value="${p.results_open || ''}"></label><button data-act="openSave" class="sm" style="margin-top:8px">공개일 저장</button>
    <p class="mut" style="margin-top:14px">마감하면 최종 점수·등급이 고정되고 연간 인사고과에 반영됩니다.</p>
    ${p.status != 'closed' ? `<button class="pri" data-act="closeP">${esc(p.label)} 마감</button>` : `<span class="tag ok">마감됨</span> <button class="sm" data-act="reopenP">마감 취소</button>`}</div></aside></div>`;
};
AFTER['hr.adj'] = () => { const f = () => { if (!$('#pkN')) return; const p = per(), c = g => $$(`.pk[data-g="${g}"]:checked`).length; $('#pkN').textContent = `선정 S ${c('S')}/${p.s_cap}명 · E+ ${c('E+')}/${p.ep_cap}명`; $('#pkN').className = c('S') > p.s_cap || c('E+') > p.ep_cap ? 'err' : 'mini'; }; f(); $('#view').onchange = f; };

// 본인평가 vs 평가자 평가 분포 비교 (매 분기)
VIEW.hr.cmp = async () => {
  const p = per(), R = (await results(p.id)).filter(r => r.do_eval && r.self_avg != null && r.r1_avg != null);
  if (!R.length) return emptyBox('본인평가와 1차 평가가 모두 제출된 인원이 아직 없습니다.');
  const evalAvg = r => r.ev2 && r.r2_avg != null ? r.r2_avg : r.r1_avg;   // 마지막 평가자 점수 (AI 가점·조정 전)
  const rows = R.map(r => { const sg = p2g(+r.self_avg), eg = p2g(+evalAvg(r)); return { ...r, sg, eg, gap: g2n(sg) - g2n(eg), d: +r.self_avg - +evalAvg(r) }; });
  const cnt = (list, k) => G8.map(g => list.filter(x => x[k] == g).length);
  const sC = cnt(rows, 'sg'), eC = cnt(rows, 'eg'), fC = cnt(rows.filter(r => r.final_grade), 'final_grade');
  const mx = Math.max(1, ...sC, ...eC, ...fC);
  const bar = (n, c) => `<div style="display:flex;align-items:center;gap:6px"><i style="display:block;height:12px;width:${n / mx * 100}%;min-width:${n ? 4 : 0}px;background:${c};border-radius:3px"></i><span class="mini">${n}</span></div>`;
  const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
  const over = rows.filter(r => r.gap >= 2).length, under = rows.filter(r => r.gap <= -2).length, same = rows.filter(r => r.gap == 0).length;
  const gapC = [-3, -2, -1, 0, 1, 2, 3].map(k => rows.filter(r => (k == -3 ? r.gap <= -3 : k == 3 ? r.gap >= 3 : r.gap == k)).length);
  // 평가자별 (1차 기준 + 2차 기준)
  const by = {};
  rows.forEach(r => {
    const add = (ev, a) => { if (!ev || a == null) return; (by[ev] ||= []).push({ self: +r.self_avg, ev: +a, g: p2g(+a) }); };
    add(r.ev1, r.r1_avg); if (r.ev2) add(r.ev2, r.r2_avg);
  });
  const allEv = avg(rows.map(r => +evalAvg(r)));
  const evRows = Object.entries(by).map(([id, l]) => ({ id, n: l.length, self: avg(l.map(x => x.self)), ev: avg(l.map(x => x.ev)), top: l.filter(x => ['S', 'E+'].includes(x.g)).length, low: l.filter(x => ['G-', 'D'].includes(x.g)).length }))
    .sort((a, b) => b.ev - a.ev);
  const sgn = v => v == null ? '–' : (v > 0 ? '+' : '') + v.toFixed(1);
  return `<div class="kpis"><div><b>${rows.length}</b><span>비교 인원</span></div><div><b>${sgn(avg(rows.map(r => r.d)))}</b><span>본인 − 평가자 평균 점수 차</span></div><div><b>${Math.round(same / rows.length * 100)}%</b><span>본인 = 평가자 등급</span></div><div><b>${over}</b><span>본인이 2칸 이상 높게</span></div><div><b>${under}</b><span>본인이 2칸 이상 낮게</span></div></div>
  <div class="card"><div class="lst-h"><h3>${esc(p.label)} 등급 분포: 본인평가 vs 평가자 vs 최종</h3><span class="mini">평가자 = 마지막 평가자 점수(AI 가점·HR 조정 전)</span></div>
   <div class="scroll"><table><thead><tr><th>등급</th><th>본인평가</th><th>평가자</th><th>최종</th></tr></thead><tbody>
   ${G8.map((g, i) => `<tr><td>${gb(g)}</td><td style="width:28%">${bar(sC[i], 'var(--mut)')}</td><td style="width:28%">${bar(eC[i], 'var(--bar)')}</td><td style="width:28%">${bar(fC[i], 'var(--ac)')}</td></tr>`).join('')}
   </tbody></table></div></div>
  <div class="grid"><div class="card"><h3>자기 객관화: 본인 등급 − 평가자 등급 (칸)</h3>
   <div class="dist" style="grid-template-columns:repeat(7,minmax(0,1fr))">${gapC.map((n, i) => `<div>${n}<i style="height:${n / Math.max(1, ...gapC) * 100}%;${i == 3 ? 'background:var(--ok)' : i > 3 ? 'background:var(--ac)' : ''}"></i></div>`).join('')}</div>
   <div class="dl" style="grid-template-columns:repeat(7,minmax(0,1fr))">${['≤-3', '-2', '-1', '0', '+1', '+2', '≥+3'].map(x => `<span>${x}</span>`).join('')}</div>
   <p class="mini">0이면 본인과 평가자가 같은 등급. +는 본인이 더 높게, −는 본인이 더 낮게 평가했습니다.</p>
   ${rows.filter(r => Math.abs(r.gap) >= 2).length ? `<div class="lbl">2칸 이상 차이</div><table class="stack"><thead><tr><th>이름</th><th>팀</th><th>본인</th><th>평가자</th><th>차이</th></tr></thead><tbody>${rows.filter(r => Math.abs(r.gap) >= 2).sort((a, b) => b.gap - a.gap).map(r => `<tr><td><b>${esc(r.name)}</b></td><td>${esc(r.team || '')}</td><td>${n1(r.self_avg)} ${gb(r.sg)}</td><td>${n1(evalAvg(r))} ${gb(r.eg)}</td><td class="num">${r.gap > 0 ? '+' : ''}${r.gap}칸</td></tr>`).join('')}</tbody></table>` : ''}</div>
  <div class="card"><h3>평가자별 기준</h3><p class="mini">평가자 평균이 전체 평균(${n1(allEv)})보다 많이 높으면 관대, 낮으면 엄격한 편입니다.</p>
   <table class="stack"><thead><tr><th>평가자</th><th>인원</th><th>본인 평균</th><th>평가 평균</th><th>전체 대비</th><th>S·E+</th><th>G-·D</th></tr></thead><tbody>
   ${evRows.map(e => `<tr><td><b>${esc(empName(e.id))}</b></td><td>${e.n}</td><td class="num">${n1(e.self)}</td><td class="num">${n1(e.ev)}</td><td class="num ${Math.abs(e.ev - allEv) >= 5 ? 'err' : ''}">${sgn(e.ev - allEv)}</td><td>${e.top}</td><td>${e.low}</td></tr>`).join('')}</tbody></table></div></div>
  <div class="card"><div class="lst-h"><h3>개인별</h3><button class="sm" data-act="cmpCsv">CSV</button></div><div class="scroll"><table class="stack"><thead><tr><th>이름</th><th>팀</th><th>1차</th><th>2차</th><th>본인</th><th>1차 점수</th><th>2차 점수</th><th>차이(점)</th><th>차이(칸)</th></tr></thead><tbody>
   ${rows.map(r => `<tr><td><b>${esc(r.name)}</b></td><td>${esc(r.team || '')}</td><td>${esc(empName(r.ev1))}</td><td>${r.ev2 ? esc(empName(r.ev2)) : '–'}</td><td>${n1(r.self_avg)} ${gb(r.sg)}</td><td class="num">${n1(r.r1_avg)}</td><td class="num">${r.ev2 ? n1(r.r2_avg) : '–'}</td><td class="num">${sgn(r.d)}</td><td class="num">${r.gap > 0 ? '+' : ''}${r.gap}</td></tr>`).join('')}</tbody></table></div></div>`;
};
AFTER['hr.cmp'] = () => { S.sel.cmpReady = true; };

VIEW.hr.report = async () => {
  const p = per(), R = await results(p.id), E = R.filter(r => r.do_eval), F = E.filter(r => r.final_grade);
  const byG = {}; F.forEach(r => (byG[r.grp] ||= []).push(r));
  S.sel.report = { p, R: E };
  return `<div class="row noprint" style="margin-bottom:12px"><button data-act="csv">CSV 내려받기</button><button data-act="print">인쇄 · PDF</button></div>
  <article class="paper"><div class="rh"><div><small>Brands Universe · 인사평가</small><h1>${esc(p.label)} 종합 결과</h1></div><small>${today()} 기준 · ${PST[p.status][0]}</small></div>
  <div class="rk"><div><b>${E.length}</b><span>평가 대상</span></div><div><b>${F.length}</b><span>등급 산출</span></div><div><b>${F.filter(r => ['S', 'E+'].includes(r.final_grade)).length}</b><span>S · E+</span></div><div><b>${F.filter(r => ['G-', 'D'].includes(r.final_grade)).length}</b><span>G- · D</span></div></div>
  <div class="rc"><div><h2>등급 분포</h2>${G8.map(g => { const n = F.filter(r => r.final_grade == g).length; return `<div class="hb ${g == 'S' ? 's' : ''}"><b>${g}</b><i style="width:${F.length ? n / F.length * 100 : 0}%"></i><span>${n}명 ${F.length ? Math.round(n / F.length * 100) : 0}%</span></div>`; }).join('')}</div>
  <div><h2>그룹별 평균</h2><table><thead><tr><th>그룹</th><th>인원</th><th>평균 점수</th></tr></thead><tbody>${Object.entries(byG).map(([g, l]) => `<tr><td>${esc(g)}</td><td>${l.length}</td><td>${n1(l.reduce((a, r) => a + +r.points, 0) / l.length)}</td></tr>`).join('')}</tbody></table></div></div>
  <h2>개인별 결과</h2><table class="nw"><thead><tr><th>이름</th><th>그룹</th><th>팀</th><th>본인</th><th>1차</th><th>2차</th><th>AI</th><th>점수</th><th>등급</th><th>조정</th><th>최종</th></tr></thead><tbody>
  ${E.map(r => `<tr><td>${esc(r.name)}</td><td>${esc(r.grp || '')}</td><td>${esc(r.team || '')}</td><td>${n1(r.self_avg)}</td><td>${n1(r.r1_avg)}</td><td>${r.ev2 ? n1(r.r2_avg) : '–'}</td><td>${r.ai || ''}</td><td>${n1(r.points)}</td><td><span class="gg ${gcl(r.grade || '')}">${r.grade || '–'}</span></td><td>${r.adj ? (r.adj > 0 ? '+1' : '-1') : ''}</td><td><span class="gg ${gcl(r.final_grade || '')}">${r.final_grade || '–'}</span></td></tr>`).join('')}</tbody></table>
  <p class="foot2">항목 5단(환산 100/83/75/70/60) 가중평균 + AI 가점(100 상한) → 8단(S 95 이상, E+ 90, E 86, E- 82, G+ 78, G 74, G- 65 이상, 그 아래 D). HR 조정 ±1칸. S ${p.s_cap}명·E+ ${p.ep_cap}명 이하 기준.</p></article>`;
};

VIEW.hr.annual = async () => {
  const fys = [...new Set(S.periods.map(p => p.fy))], fy = S.sel.fy || fys.at(-1); S.sel.fy = fy;
  const A = await q(sb.rpc('annual_results', { f: fy }));
  S.sel.annual = A;
  return `<div class="card"><div class="lst-h"><h3>${esc(fy)} 연간 인사고과 (7/1 ~ 6/30)</h3><span class="row">${sel('fySel', fys, fy, 'data-act="fy"')}<button class="sm" data-act="annCsv">CSV</button></span></div>
  <p class="mut">마감된 분기 최종 등급을 8단 환산값(S 100 · E+ 95 · E 90 · E- 85 · G+ 80 · G 75 · G- 65 · D 30)으로 바꿔 평균하고, 평균에 가장 가까운 등급을 연간 등급으로 냅니다(같은 거리면 위 등급). 7월 1일 인사발령·처우조정 검토에 씁니다.</p>
  ${A.length ? `<div class="scroll"><table class="stack"><thead><tr><th>이름</th><th>그룹</th><th>3Q</th><th>4Q</th><th>1Q</th><th>2Q</th><th>연평균</th><th>연간 등급</th><th>인사발령 검토</th><th>처우조정 메모</th></tr></thead><tbody>
  ${A.map(r => `<tr data-e="${r.employee_id}"><td><b>${esc(r.name)}</b></td><td>${esc(r.grp || '')}</td>${['q3', 'q4', 'q1', 'q2'].map(k => `<td>${gb(r[k])}</td>`).join('')}<td class="num">${n1(r.avg_points)}</td><td>${gb(r.grade)}</td>
   <td><input type="checkbox" data-f="move" ${r.move ? 'checked' : ''} ${isHR() ? '' : 'disabled'} aria-label="${esc(r.name)} 인사발령 검토"></td><td><input data-f="memo" value="${esc(r.memo)}" ${isHR() ? '' : 'disabled'} aria-label="${esc(r.name)} 메모"></td></tr>`).join('')}</tbody></table></div>
  ${isHR() ? '<button class="pri" data-act="annSave" style="margin-top:12px">저장</button>' : ''}` : emptyBox('마감된 분기가 아직 없습니다.')}</div>`;
};

/* =================================================================
   관리자
   ================================================================= */
const empOpts = (none) => [...(none ? [['', none]] : []), ...Object.values(S.emp).filter(e => e.active).sort((a, b) => a.name.localeCompare(b.name, 'ko')).map(e => [e.id, `${e.name} · ${e.team || e.grp || ''}`])];
VIEW.adm.map = async () => {
  const p = per(), A = S.asg.filter(a => a.period_id == p.id).sort((a, b) => (S.emp[a.employee_id]?.grp || '').localeCompare(S.emp[b.employee_id]?.grp || '') || empName(a.employee_id).localeCompare(empName(b.employee_id), 'ko'));
  const missing = Object.values(S.emp).filter(e => e.active && !A.some(a => a.employee_id == e.id));
  const others = S.periods.filter(x => x.id != p.id && S.asg.some(a => a.period_id == x.id));
  return `<div class="card"><div class="lst-h"><h3>${esc(p.label)} 평가자 지정</h3><span class="mini">바꾸면 바로 저장됩니다. 2차를 비우면 1차 평가로 끝납니다.</span></div>
   ${!A.length && others.length ? `<div class="note">이 회차에 평가자 지정이 없습니다. ${sel('cpFrom', others.map(x => [x.id, x.label]), others.at(-1).id)} <button class="sm" data-act="copyAsg">에서 복사</button></div>` : ''}
   <div class="scroll"><table class="stack"><thead><tr><th>이름</th><th>그룹 · 팀</th><th>1차 평가자</th><th>2차 평가자</th><th>평가</th><th>목표</th></tr></thead><tbody>
   ${A.map(a => `<tr><td><b>${esc(empName(a.employee_id))}</b><div class="mini">${esc(S.emp[a.employee_id]?.rank || '')}</div></td><td>${esc(S.emp[a.employee_id]?.grp || '')}<div class="mini">${esc(S.emp[a.employee_id]?.team || '')}</div></td>
    <td>${sel('e1_' + a.employee_id, empOpts('지정 안 함'), a.ev1, `data-act="asg" data-e="${a.employee_id}" data-f="ev1" aria-label="${esc(empName(a.employee_id))} 1차"`)}</td>
    <td>${sel('e2_' + a.employee_id, empOpts('없음 (1차로 끝)'), a.ev2, `data-act="asg" data-e="${a.employee_id}" data-f="ev2" aria-label="${esc(empName(a.employee_id))} 2차"`)}</td>
    <td><input type="checkbox" ${a.do_eval ? 'checked' : ''} data-act="asg" data-e="${a.employee_id}" data-f="do_eval" aria-label="평가 대상"></td><td><input type="checkbox" ${a.do_goal ? 'checked' : ''} data-act="asg" data-e="${a.employee_id}" data-f="do_goal" aria-label="목표수립 대상"></td></tr>`).join('')}</tbody></table></div>
   ${missing.length ? `<div class="row" style="margin-top:12px">${sel('addAsg', missing.map(e => [e.id, e.name]), '')}<button class="sm" data-act="addAsg">이 회차 대상에 추가</button></div>` : ''}</div>`;
};

VIEW.adm.sch = async () => {
  return `${S.periods.map(p => `<div class="card"><div class="row sp"><h3>${esc(p.label)}</h3>${tag(PST, p.status)}</div>
   <div class="two"><label>상태 ${sel('ps_' + p.id, Object.entries(PST).map(([k, v]) => [k, v[0]]), p.status)}</label><label>결과 공개일<input type="date" id="po_${p.id}" value="${p.results_open || ''}"></label>
   <label>2차 사유 필수 차이(8단 칸 수)<input type="number" id="pg_${p.id}" min="1" max="7" value="${p.gap_steps}"></label><label>S 최대 인원(회사 전체)<input type="number" id="pd_${p.id}" min="0" max="60" value="${p.s_cap}"></label><label>E+ 최대 인원(회사 전체)<input type="number" id="pe_${p.id}" min="0" max="60" value="${p.ep_cap}"></label><label>D 최대 인원(회사 전체)<input type="number" id="pdd_${p.id}" min="0" max="60" value="${p.d_cap}"></label></div>
   <label class="ck" style="margin-top:12px"><input type="checkbox" id="pa_${p.id}" ${p.ai_enabled ? 'checked' : ''}> AI 성과 가점 사용</label>
   <div class="scroll"><table><thead><tr><th>단계</th><th>이름</th><th>시작</th><th>끝</th></tr></thead><tbody>
   ${Object.entries(KIND).map(([k, t]) => { const x = schOf(p.id, k); return `<tr><td>${t}</td><td><input id="st_${p.id}_${k}" value="${esc(x?.title || '')}" placeholder="쓰지 않으면 비워 두기"></td><td><input type="date" id="sa_${p.id}_${k}" value="${x?.start_date || ''}"></td><td><input type="date" id="sb_${p.id}_${k}" value="${x?.end_date || ''}"></td></tr>`; }).join('')}
   </tbody></table></div><button class="pri" data-act="perSave" data-p="${p.id}" style="margin-top:12px">${esc(p.label)} 저장</button></div>`).join('')}
   <div class="card"><h3>새 회차 추가</h3><div class="two"><label>회계연도<input id="nFy" placeholder="FY28"></label><label>분기 ${sel('nQ', ['3Q', '4Q', '1Q', '2Q'], '3Q')}</label><label>시작일<input type="date" id="nA"></label><label>종료일<input type="date" id="nB"></label></div>
   <button data-act="perAdd" style="margin-top:12px">회차 추가</button></div>`;
};

VIEW.adm.emp = async () => {
  const E = Object.values(S.emp).sort((a, b) => (a.grp || '').localeCompare(b.grp || '') || a.name.localeCompare(b.name, 'ko'));
  return `<div class="card"><h3>로그인 계정</h3><p class="mut">직원 계정은 Supabase에서 만듭니다. 이 화면의 <b>계정 만들기</b>는 Supabase에 'admin-users' 기능을 올려 둔 뒤에 동작합니다(설치 안내서 5단계). 아직이면 Supabase 대시보드 > Authentication > Users > Add user 에서 만들어도 됩니다.</p>
   <div class="two"><label>임시 비밀번호 (10자 이상)<input id="tmpPw" value="" placeholder="예: Bu!2027-start"></label><div></div></div>
   <div class="row" style="margin-top:10px"><button data-act="acctAll">명단 전체 계정 만들기 (이미 있으면 건너뜀)</button></div></div>
  <div class="card"><div class="lst-h"><h3>직원 명단 (${E.length}명)</h3></div><div class="scroll"><table class="stack"><thead><tr><th>이름</th><th>이메일</th><th>그룹</th><th>팀</th><th>직무</th><th>직급</th><th>재직</th><th>계정</th></tr></thead><tbody>
   ${E.map(e => `<tr><td><b>${esc(e.name)}</b></td><td>${esc(e.email)}</td><td>${esc(e.grp || '')}</td><td>${esc(e.team || '')}</td><td>${esc(e.job || '')}</td><td>${esc(e.rank || '')}</td>
    <td><input type="checkbox" ${e.active ? 'checked' : ''} data-act="empActive" data-e="${e.id}" aria-label="${esc(e.name)} 재직"></td><td><button class="sm" data-act="acctReset" data-email="${esc(e.email)}">비밀번호 초기화</button></td></tr>`).join('')}</tbody></table></div></div>
  <div class="card"><h3>직원 추가</h3><div class="two"><label>이름<input id="neName"></label><label>이메일<input id="neEmail" type="email" placeholder="name${COMPANY_DOMAIN}"></label><label>영문 이름<input id="neEn"></label><label>그룹<input id="neGrp"></label><label>팀<input id="neTeam"></label><label>직무<input id="neJob"></label><label>직급<input id="neRank"></label></div>
   <button class="pri" data-act="empAdd" style="margin-top:12px">추가</button></div>`;
};

VIEW.adm.goals = async () => {
  const p = per();
  return `<div class="card"><h3>${esc(p.label)} 목표 일괄 등록</h3>
  <p class="mut">이미 다른 시스템(JADE 등)에서 합의한 목표를 한 번에 옮길 때 씁니다. 엑셀에서 아래 열 순서로 만든 뒤 CSV(UTF-8)로 저장해 올리세요. 등록한 목표는 <b>확정</b> 상태가 되어 바로 본인평가를 할 수 있습니다. 같은 사람의 기존 목표는 지우고 새로 넣습니다.</p>
  <div class="ro">이메일,목표명,성과지표,목표치,가중치
hggwak${COMPANY_DOMAIN},매출 달성,매출액,30억,40</div>
  <input type="file" id="gCsv" accept=".csv,text/csv" style="margin-top:12px"><div id="gPrev"></div></div>`;
};

VIEW.adm.auth = async () => {
  const A = await q(sb.from('admins').select('*'));
  return `<div class="card"><h3>관리자 권한</h3><p class="mut">최고 관리자: 모든 기능과 권한 부여 · HR 관리자: 평가 운영(평가자·일정·조정·마감) · 결과 열람: 종합 결과와 연간 인사고과만 봅니다. 관리자도 <b>본인</b>의 평가 점수는 볼 수 없습니다.</p>
  <table class="stack"><thead><tr><th>이름</th><th>소속</th><th>권한</th><th>부여일</th><th></th></tr></thead><tbody>
  ${A.map(a => `<tr><td><b>${esc(empName(a.employee_id))}</b></td><td>${esc(S.emp[a.employee_id]?.team || '')}</td><td>${sel('ar_' + a.employee_id, Object.entries(ROLEN), a.role, `data-act="roleSet" data-e="${a.employee_id}"`)}</td><td>${fd(a.granted_at.slice(0, 10))}</td><td><button class="sm" data-act="roleDel" data-e="${a.employee_id}">회수</button></td></tr>`).join('')}</tbody></table>
  <div class="row" style="margin-top:12px">${sel('newAdm', empOpts().filter(([id]) => !A.some(a => a.employee_id == id)), '')}${sel('newRole', Object.entries(ROLEN), 'viewer')}<button class="pri sm" data-act="roleAdd">권한 부여</button></div></div>`;
};

VIEW.adm.log = async () => {
  const L = await q(sb.from('audit_log').select('*').order('id', { ascending: false }).limit(300));
  return `<div class="card"><h3>변경 기록 (최근 300건)</h3><table class="stack"><thead><tr><th>시각</th><th>누가</th><th>내용</th></tr></thead><tbody>
  ${L.map(l => `<tr><td class="tld">${new Date(l.at).toLocaleString('ko-KR')}</td><td>${esc(empName(l.actor))}</td><td>${esc(l.action)}</td></tr>`).join('') || '<tr><td colspan="3" class="mut">기록이 없습니다.</td></tr>'}</tbody></table></div>`;
};
AFTER['adm.goals'] = () => {
  $('#gCsv').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    const rows = parseCsv(await f.text()).filter(r => r.length >= 5 && r[0].includes('@'));
    const byE = {}; const bad = [];
    rows.forEach(r => { const em = r[0].trim().toLowerCase(), emp = Object.values(S.emp).find(x => x.email == em); if (!emp) bad.push(em); else (byE[emp.id] ||= []).push({ title: r[1].trim(), kpi: r[2].trim(), target: r[3].trim(), weight: parseInt(r[4]) || 0 }); });
    const sums = Object.entries(byE).map(([id, l]) => [id, l.length, l.reduce((a, x) => a + x.weight, 0)]);
    S.sel.gImport = byE;
    $('#gPrev').innerHTML = `<div class="lbl">미리보기</div><table class="stack"><thead><tr><th>이름</th><th>목표 수</th><th>가중치 합</th></tr></thead><tbody>${sums.map(([id, n, w]) => `<tr><td>${esc(empName(id))}</td><td>${n}</td><td class="${w == 100 ? '' : 'err'}">${w}%</td></tr>`).join('')}</tbody></table>
     ${bad.length ? `<p class="err">명단에 없는 이메일: ${esc([...new Set(bad)].join(', '))}</p>` : ''}<button class="pri" data-act="gImport" style="margin-top:12px">${sums.length}명 목표 등록</button>`;
  };
};
function parseCsv(t) {
  t = t.replace(/^﻿/, ''); const out = []; let row = [], cur = '', qq = false;
  for (let i = 0; i < t.length; i++) { const c = t[i];
    if (qq) { if (c == '"' && t[i + 1] == '"') { cur += '"'; i++; } else if (c == '"') qq = false; else cur += c; }
    else if (c == '"') qq = true; else if (c == ',') { row.push(cur); cur = ''; } else if (c == '\n' || c == '\r') { if (c == '\r' && t[i + 1] == '\n') i++; row.push(cur); out.push(row); row = []; cur = ''; } else cur += c; }
  if (cur || row.length) { row.push(cur); out.push(row); } return out;
}
function download(name, text) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' })); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }
const csvLine = a => a.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',');

/* =================================================================
   이벤트
   ================================================================= */
document.addEventListener('click', async e => {
  const t = e.target.closest('[data-act]'); if (!t) return;
  const d = t.dataset, p = per();
  if (t.tagName == 'SELECT' || (t.tagName == 'INPUT' && t.type != 'button')) return;
  switch (d.act) {
    case 'pwToggle': { const i = $('#lgP'); i.type = i.type == 'password' ? 'text' : 'password'; t.textContent = i.type == 'password' ? '보기' : '숨기기'; t.setAttribute('aria-pressed', i.type == 'text'); break; }
    case 'pwHelp': $('#lgHelp').hidden = false; break;
    case 'logout': logout(); break;
    case 'role': S.view = d.k; S.tab = views()[d.k].tabs[0][0]; render(); break;
    case 'tab': S.tab = d.k; render(); break;
    case 'pick': S.sel[d.k] = d.id; render(); break;
    case 'score': { const box = t.closest('[data-gid]'); box.dataset.score = d.s; box.querySelectorAll('[data-act=score]').forEach(b => { b.classList.toggle('on', b == t); b.setAttribute('aria-pressed', b == t); }); S.sel.onScore?.(); break; }
    case 'goalStart': run(() => q(sb.from('goal_sheets').insert({ period_id: p.id, employee_id: S.me.id }))).then(ok => ok && render()); break;
    case 'goalAdd': { S.sel.goalRows = readGoalRows(); S.sel.goalRows.push({ seq: S.sel.goalRows.length + 1, title: '', kpi: '', target: '', weight: 0, plan: '' }); $('#gRows').innerHTML = goalRowsHtml(S.sel.goalRows, ''); AFTER['me.goal'](); break; }
    case 'goalDel': { S.sel.goalRows = readGoalRows(); S.sel.goalRows.splice(+d.i, 1); $('#gRows').innerHTML = goalRowsHtml(S.sel.goalRows, ''); AFTER['me.goal'](); break; }
    case 'goalSave': goalSave(false); break;
    case 'goalReq': if (goalChecks().some(([ok, , r]) => r && !ok)) toast('빨간 표시 항목을 먼저 채워 주세요'); else goalSave(true); break;
    case 'selfSave': selfSave(false); break;
    case 'selfSub': if (selfChecks().some(([ok, , r]) => r && !ok)) toast('빨간 표시 항목을 먼저 채워 주세요'); else if (confirm('제출하면 고칠 수 없습니다. 제출할까요?')) selfSave(true); break;
    case 'aiStart': run(() => q(sb.from('ai_claims').insert({ period_id: p.id, employee_id: S.me.id }))).then(ok => ok && render()); break;
    case 'aiSave': aiSave(false); break;
    case 'aiSub': if (aiChecks().some(([ok, , r]) => r && !ok)) toast('빨간 표시 항목을 먼저 채워 주세요'); else if (confirm('제출하면 고칠 수 없습니다. 제출할까요?')) aiSave(true); break;
    case 'dl': { e.preventDefault(); const { data, error } = await sb.storage.from('evidence').createSignedUrl(d.path, 300); if (error) toast(cleanErr(error)); else window.open(data.signedUrl, '_blank', 'noopener'); break; }
    case 'rmfile': if (confirm('이 파일을 삭제할까요?')) run(async () => { await q(sb.storage.from('evidence').remove([d.path])); await q(sb.from('evidence').delete().eq('id', d.id)); }, '삭제했습니다').then(ok => ok && render()); break;
    case 'pwChange': { const a = val('pw1'), b = val('pw2'); if (a.length < 10) return toast('10자 이상으로 정해 주세요'); if (a != b) return toast('두 비밀번호가 다릅니다');
      run(async () => { const { error } = await sb.auth.updateUser({ password: a, data: { must_change_password: false } }); if (error) throw error; S.mustChange = false; }, '비밀번호를 바꿨습니다').then(ok => ok && render()); break; }
    case 'agreeOk': run(() => q(sb.from('goal_sheets').update({ status: 'ok', reject_reason: null }).eq('period_id', p.id).eq('employee_id', S.sel.agree)), '확정했습니다').then(ok => ok && render()); break;
    case 'agreeRej': { const r = val('rejR').trim(); if (!r) return toast('반려 사유를 적어 주세요'); run(() => q(sb.from('goal_sheets').update({ status: 'rej', reject_reason: r }).eq('period_id', p.id).eq('employee_id', S.sel.agree)), '반려했습니다').then(ok => ok && render()); break; }
    case 'rateSave': rateSave(false); break;
    case 'rateSub': if ($$('.it2').some(x => !x.dataset.score)) toast('모든 항목에 점수를 매겨 주세요'); else if ($$('.it2').some(x => x.dataset.score == '5' && x.querySelector('[data-f=comment]').value.trim().length < 5)) toast('5점(S) 항목에는 근거를 적어 주세요'); else if (val('rOv').trim().length < 20) toast('종합의견을 20자 이상 적어 주세요. 피평가자에게 공개됩니다'); else if (['S', 'E+'].includes(S.sel.rateGrade) && val('rRec').trim().length < 20) toast('S·E+ 추천 사유를 20자 이상 적어 주세요'); else if (confirm('제출하면 고칠 수 없습니다. 제출할까요?')) rateSave(true); break;
    case 'r1aiSave': run(() => q(sb.from('ai_reviews').upsert({ period_id: p.id, employee_id: S.sel.r1ai, r1_check: val('r1Chk') || null, r1_pt: val('r1Pt') === '' ? null : +val('r1Pt'), r1_comment: val('r1Cm') }, { onConflict: 'period_id,employee_id' })), '저장했습니다').then(ok => ok && render()); break;
    case 'hraiSave': { const pt = val('hPt') === '' ? null : +val('hPt'); if (val('hDone') && pt == null) return toast('확정 가점을 고르세요');
      run(async () => { const ex = (await q(sb.from('ai_reviews').select('employee_id').eq('period_id', p.id).eq('employee_id', S.sel.hrai)))[0];
        const body = { hr_pt: pt, hr_amount: val('hAmt'), hr_comment: val('hCm'), hr_done: !!val('hDone'), ceo_ok: pt == 5 ? !!val('hCeo') : null };
        if (ex) await q(sb.from('ai_reviews').update(body).eq('period_id', p.id).eq('employee_id', S.sel.hrai)); else await q(sb.from('ai_reviews').insert({ period_id: p.id, employee_id: S.sel.hrai, ...body })); }, '저장했습니다').then(ok => ok && render()); break; }
    case 'adjSave': run(async () => { const rows = $$('tr[data-e]').map(r => { const id = r.dataset.e; return { period_id: p.id, employee_id: id, adj: +val('adj_' + id), category: val('cat_' + id) || null, reason: val('rs_' + id) || '' }; });
        const bad = rows.find(r => r.adj != 0 && (!r.category || !r.reason.trim())); if (bad) throw new Error(`${empName(bad.employee_id)}: 조정하려면 사유 구분과 사유가 필요합니다`);
        await q(sb.from('hr_results').upsert(rows, { onConflict: 'period_id,employee_id' })); }, '저장했습니다').then(ok => ok && render()); break;
    case 'calib': { const pk = $$('.pk'), n = pk.filter(x => x.checked).length;
      const cS = pk.filter(x => x.checked && x.dataset.g == 'S').length, cE = pk.filter(x => x.checked && x.dataset.g == 'E+').length;
      if (cS > p.s_cap || cE > p.ep_cap) return toast(`선정 인원이 기준보다 많습니다 (S ${cS}/${p.s_cap}, E+ ${cE}/${p.ep_cap})`);
      if (!confirm(`선정 ${n}명. 선정되지 않은 추천자 ${pk.length - n}명은 결과 등급이 한 칸 내려갑니다. 적용할까요?`)) return;
      run(async () => { for (const x of pk) { const id = x.dataset.e;
        const body = x.checked ? { picked: true, adj: 0, category: null, reason: '' } : { picked: false, adj: -1, category: 'S·E+ 인원 조정 (calibration)', reason: '전사 S·E+ 가이드 인원 외 추천자' };
        await q(sb.from('hr_results').upsert({ period_id: p.id, employee_id: id, ...body }, { onConflict: 'period_id,employee_id' })); } }, 'calibration을 적용했습니다').then(ok => ok && render()); break; }
    case 'openSave': run(async () => { await q(sb.from('periods').update({ results_open: val('rOpen') || null }).eq('id', p.id)); await loadCore(); }, '저장했습니다').then(ok => ok && render()); break;
    case 'closeP': if (confirm(`${p.label}을 마감할까요? 최종 점수·등급이 고정됩니다.`)) run(async () => {
        let r = await sb.rpc('close_period', { p: p.id });
        if (r.error && /기준\(/.test(r.error.message)) { if (!confirm(cleanErr(r.error) + '\n\n그래도 마감할까요?')) return; r = await sb.rpc('close_period', { p: p.id, force: true }); }
        if (r.error) throw r.error; await loadCore(); toast(`${r.data}명 확정하고 마감했습니다`); }).then(ok => ok && render()); break;
    case 'reopenP': if (confirm('마감을 취소할까요?')) run(async () => { await q(sb.rpc('reopen_period', { p: p.id })); await loadCore(); }, '마감을 취소했습니다').then(ok => ok && render()); break;
    case 'csv': { const { p: pp, R } = S.sel.report; download(`${pp.label}_종합결과.csv`, [csvLine(['이름', '그룹', '팀', '직무', '직급', '1차 평가자', '2차 평가자', '본인', '1차', '2차', 'AI 가점', '점수', '등급', 'HR 조정', '최종 등급']), ...R.map(r => csvLine([r.name, r.grp, r.team, r.job, r.rank, empName(r.ev1), r.ev2 ? empName(r.ev2) : '', r.self_avg, r.r1_avg, r.r2_avg, r.ai, r.points, r.grade, r.adj, r.final_grade]))].join('\n')); break; }
    case 'cmpCsv': { const p2 = per(); const R = (await results(p2.id)).filter(r => r.do_eval && r.self_avg != null && r.r1_avg != null);
      download(`${p2.label}_본인vs평가자.csv`, [csvLine(['이름', '그룹', '팀', '1차 평가자', '2차 평가자', '본인 점수', '본인 등급', '1차 점수', '2차 점수', '평가자 등급', '차이(점)', '차이(칸)', '최종 등급']),
        ...R.map(r => { const ea = r.ev2 && r.r2_avg != null ? +r.r2_avg : +r.r1_avg, sg = p2g(+r.self_avg), eg = p2g(ea); return csvLine([r.name, r.grp, r.team, empName(r.ev1), r.ev2 ? empName(r.ev2) : '', r.self_avg, sg, r.r1_avg, r.r2_avg, eg, (+r.self_avg - ea).toFixed(1), g2n(sg) - g2n(eg), r.final_grade]); })].join('\n')); break; }
    case 'print': window.print(); break;
    case 'annCsv': download(`${S.sel.fy}_연간인사고과.csv`, [csvLine(['이름', '그룹', '3Q', '4Q', '1Q', '2Q', '연평균', '연간 등급', '인사발령 검토', '처우조정 메모']), ...S.sel.annual.map(r => csvLine([r.name, r.grp, r.q3, r.q4, r.q1, r.q2, r.avg_points, r.grade, r.move ? 'Y' : '', r.memo]))].join('\n')); break;
    case 'annSave': run(() => q(sb.from('annual_notes').upsert($$('tr[data-e]').map(r => ({ fy: S.sel.fy, employee_id: r.dataset.e, move: r.querySelector('[data-f=move]').checked, memo: r.querySelector('[data-f=memo]').value })), { onConflict: 'fy,employee_id' })), '저장했습니다'); break;
    case 'copyAsg': run(async () => { const src = S.asg.filter(a => a.period_id == val('cpFrom')); await q(sb.from('assignments').insert(src.map(a => ({ period_id: p.id, employee_id: a.employee_id, ev1: a.ev1, ev2: a.ev2, do_eval: true, do_goal: true })))); await loadCore(); }, '복사했습니다').then(ok => ok && render()); break;
    case 'addAsg': run(async () => { await q(sb.from('assignments').insert({ period_id: p.id, employee_id: val('addAsg') })); await loadCore(); }, '추가했습니다').then(ok => ok && render()); break;
    case 'perSave': { const id = d.p; run(async () => {
        await q(sb.from('periods').update({ status: val('ps_' + id), results_open: val('po_' + id) || null, gap_steps: +val('pg_' + id) || 2, s_cap: val('pd_' + id) === '' ? 2 : +val('pd_' + id), ep_cap: val('pe_' + id) === '' ? 2 : +val('pe_' + id), d_cap: val('pdd_' + id) === '' ? 2 : +val('pdd_' + id), ai_enabled: !!val('pa_' + id) }).eq('id', id));
        for (const k of Object.keys(KIND)) { const ti = val(`st_${id}_${k}`).trim(), a = val(`sa_${id}_${k}`), b = val(`sb_${id}_${k}`);
          if (ti && a && b) await q(sb.from('schedules').upsert({ period_id: id, kind: k, title: ti, start_date: a, end_date: b }, { onConflict: 'period_id,kind' }));
          else await q(sb.from('schedules').delete().eq('period_id', id).eq('kind', k)); }
        await loadCore(); }, '저장했습니다').then(ok => ok && render()); break; }
    case 'perAdd': { const fy = val('nFy').trim().toUpperCase(), qq = val('nQ'); if (!/^FY\d\d$/.test(fy) || !val('nA') || !val('nB')) return toast('회계연도(예: FY28)와 기간을 넣어 주세요');
      run(async () => { await q(sb.from('periods').insert({ id: `${fy}-${qq}`, fy, q: qq, label: `${fy} ${qq}`, start_date: val('nA'), end_date: val('nB'), ai_enabled: true })); await loadCore(); }, '추가했습니다').then(ok => ok && render()); break; }
    case 'empAdd': { const em = val('neEmail').trim().toLowerCase(); if (!val('neName').trim() || !em.endsWith(COMPANY_DOMAIN)) return toast(`이름과 회사 이메일(${COMPANY_DOMAIN})을 넣어 주세요`);
      run(async () => { const r = await q(sb.from('employees').insert({ email: em, name: val('neName').trim(), name_en: val('neEn'), grp: val('neGrp'), team: val('neTeam'), job: val('neJob'), rank: val('neRank') }).select()); S.emp[r[0].id] = r[0]; }, '추가했습니다. 평가자 지정에서 회차 대상에 넣어 주세요').then(ok => ok && render()); break; }
    case 'acctAll': case 'acctReset': { const pw = val('tmpPw') || ''; if (pw.length < 10) return toast('임시 비밀번호를 10자 이상 넣어 주세요 (위 칸)');
      const emails = d.act == 'acctAll' ? Object.values(S.emp).filter(x => x.active).map(x => x.email) : [d.email];
      if (d.act == 'acctReset' && !confirm(`${d.email} 비밀번호를 임시 비밀번호로 초기화할까요?`)) return;
      run(async () => { const { data, error } = await sb.functions.invoke('admin-users', { body: { action: d.act == 'acctAll' ? 'create' : 'reset', emails, password: pw } });
        if (error) throw new Error('계정 기능(admin-users)이 아직 설치되지 않았거나 실패했습니다: ' + (error.context?.statusText || error.message));
        toast(`완료: 새로 만듦 ${data.created ?? 0} · 이미 있음 ${data.skipped ?? 0} · 초기화 ${data.reset ?? 0}${data.failed?.length ? ` · 실패 ${data.failed.length}` : ''}`); }); break; }
    case 'gImport': run(async () => { for (const [id, l] of Object.entries(S.sel.gImport)) {
        await q(sb.from('goals').delete().eq('period_id', p.id).eq('employee_id', id));
        await q(sb.from('goal_sheets').upsert({ period_id: p.id, employee_id: id, status: 'ok', opinion: '(일괄 등록)' }, { onConflict: 'period_id,employee_id' }));
        await q(sb.from('goals').insert(l.map((g, i) => ({ ...g, seq: i + 1, period_id: p.id, employee_id: id })))); } }, '등록했습니다').then(ok => ok && render()); break;
    case 'roleAdd': run(async () => { await q(sb.from('admins').insert({ employee_id: val('newAdm'), role: val('newRole'), granted_by: S.me.id })); }, '권한을 부여했습니다').then(ok => ok && render()); break;
    case 'roleDel': if (confirm(`${empName(d.e)}의 권한을 회수할까요?`)) run(() => q(sb.from('admins').delete().eq('employee_id', d.e)), '회수했습니다').then(ok => ok && render()); break;
  }
});

document.addEventListener('change', async e => {
  const t = e.target, d = t.dataset, p = per();
  if (d.act == 'per') { S.pid = t.value; render(); }
  else if (d.act == 'fy') { S.sel.fy = t.value; render(); }
  else if (d.act == 'asg') {
    const v = t.type == 'checkbox' ? t.checked : (t.value || null);
    if ((d.f == 'ev1' || d.f == 'ev2') && v == d.e) { toast('본인을 평가자로 지정할 수 없습니다'); render(); return; }
    run(async () => { await q(sb.from('assignments').update({ [d.f]: v }).eq('period_id', p.id).eq('employee_id', d.e)); const a = S.asg.find(x => x.period_id == p.id && x.employee_id == d.e); a[d.f] = v; }, '저장했습니다');
  }
  else if (d.act == 'rollback' && t.value) {
    const k = t.value, nm = empName(d.e);
    if (!confirm(`${nm}의 ${{ goal: '목표', self: '본인평가', r1: '1차 평가', r2: '2차 평가', ai: 'AI 사례' }[k]}를 작성중으로 되돌릴까요?`)) { t.value = ''; return; }
    run(async () => {
      if (k == 'goal') await q(sb.from('goal_sheets').update({ status: 'draft' }).eq('period_id', p.id).eq('employee_id', d.e));
      else if (k == 'ai') await q(sb.from('ai_claims').update({ status: 'draft' }).eq('period_id', p.id).eq('employee_id', d.e));
      else await q(sb.from('reviews').update({ status: 'draft' }).eq('period_id', p.id).eq('employee_id', d.e).eq('stage', k));
    }, '되돌렸습니다').then(ok => ok && render());
  }
  else if (d.act == 'empActive') run(async () => { await q(sb.from('employees').update({ active: t.checked }).eq('id', d.e)); S.emp[d.e].active = t.checked; }, '저장했습니다');
  else if (d.act == 'roleSet') run(() => q(sb.from('admins').update({ role: t.value }).eq('employee_id', d.e)), '바꿨습니다').then(ok => ok || render());
  else if (d.act == 'upload') {
    const files = [...t.files]; if (!files.length) return;
    const existing = $$(`[data-act=rmfile]`).filter(b => b.dataset.path.split('/')[2] == d.ref).length;
    const room = FMAX - existing; if (files.length > room) toast(`증빙 파일은 최대 ${FMAX}개까지입니다. ${Math.max(0, room)}개만 올립니다`);
    run(async () => {
      for (const f of files.slice(0, Math.max(0, room))) {
        const ext = (f.name.match(/\.([a-z0-9]{1,8})$/i)?.[1] || 'bin').toLowerCase();
        const path = `${d.p}/${S.me.id}/${d.ref}/${crypto.randomUUID()}.${ext}`;
        await q(sb.storage.from('evidence').upload(path, f, { contentType: f.type || 'application/octet-stream' }));
        try { await q(sb.from('evidence').insert({ period_id: d.p, employee_id: S.me.id, ref: d.ref, path, name: f.name, size: f.size })); }
        catch (err) { await sb.storage.from('evidence').remove([path]); throw err; }
      }
    }, '올렸습니다').then(ok => ok && render());
  }
});

sb.auth.onAuthStateChange((ev) => { if (ev == 'SIGNED_OUT') document.body.classList.add('lo'); });
boot();
