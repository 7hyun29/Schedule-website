"""수정 창 15종: 창을 연 뒤 편집권이 바뀌거나 다른 탭이 같은 기록을 고치고 지워도 입력이 사라지지 않고,
저장했다고 안내한 것은 실제로 저장돼 있어야 한다.   실행: python3 tests/edit_sheets.py [index.html 경로]"""
import json
from tab_guard import Env, check, idle, ls, stored, toast, KEY, main

SEED = {'v': 1, 'settings': {'focus': 25, 'rest': 5, 'seeded': ['feynman']},
        'tasks': [{'id': 't1', 'title': '원래 일정', 'cat': 'prod', 'date': '2027-01-01', 'time': '', 'status': 'todo', 'note': '원래 메모', 'doneAt': ''}],
        'projects': [{'id': 'p1', 'name': '원래 프로젝트', 'tags': [], 'due': '', 'progress': 10, 'note': '', 'subs': [{'id': 's1', 'text': '원래 세부', 'done': True}]}],
        'pieces': [{'id': 'q1', 'title': '원래 곡', 'composer': '', 'section': '', 'logs': [], 'subs': []}],
        'memos': [{'id': 'm1', 'title': '', 'body': '원래 메모', 'pin': False, 'created': '', 'updated': ''}],
        'routines': [{'id': 'r1', 'title': '원래 데일리', 'kind': 'learn', 'note': '', 'link': '', 'days': []}],
        'maybe': [{'id': 'b1', 'title': '원래 되면', 'cat': 'prod', 'done': False, 'doneAt': '', 'subs': []}],
        'days': [{'id': '2027-01-01', 'wake': '', 'blocks': [], 'goals': [{'id': 'g1', 'title': '원래 목표', 'cat': 'prod', 'ref': {'type': 'custom', 'id': 'g1'}, 'done': False, 'subs': []}]}],
        'inbox': [{'id': 'i1', 'text': '원래 할 일', 'cat': '', 'pin': False, 'at': ''}],
        'inboxCats': [{'id': 'c1', 'name': '원래 카테고리', 'color': '#5b9cf5'}],
        'rtGroups': [{'id': 'rg1', 'name': '원래 그룹'}],
        'curDay': '2027-01-01'}
D = "__T.S.days.find(d=>d.id==='2027-01-01')"
F = lambda k, i: f"__T.S.{k}.find(x=>x.id==='{i}')"
RM = lambda k, i: f"__T.S.{k}=__T.S.{k}.filter(x=>x.id!=='{i}')"
get = lambda k, i, f: (lambda o: next((x.get(f) for x in o[k] if x['id'] == i), None))
# 이름: (동작, data, 입력 칸, 다른 탭의 수정 JS, 삭제 JS, 저장된 값 읽기)
CASES = {
    '일정': ('edit-task', {'id': 't1'}, '#f-title', F('tasks', 't1') + ".title='상대'", RM('tasks', 't1'), get('tasks', 't1', 'title')),
    '프로젝트': ('edit-proj', {'id': 'p1'}, '#f-name', F('projects', 'p1') + ".name='상대'", RM('projects', 'p1'), get('projects', 'p1', 'name')),
    '연습곡': ('edit-piece', {'id': 'q1'}, '#f-ptitle', F('pieces', 'q1') + ".title='상대'", RM('pieces', 'q1'), get('pieces', 'q1', 'title')),
    '연습 기록': ('add-log', {'id': 'q1'}, '#f-ltext', None, RM('pieces', 'q1'), lambda o: next((q['logs'][0]['text'] for q in o['pieces'] if q['logs']), None)),
    '메모': ('memo-edit', {'id': 'm1'}, '#mm-body', F('memos', 'm1') + ".body='상대'", RM('memos', 'm1'), get('memos', 'm1', 'body')),
    '데일리': ('rt-edit', {'id': 'r1'}, '#rt-title', F('routines', 'r1') + ".title='상대'", RM('routines', 'r1'), get('routines', 'r1', 'title')),
    '미분류 할 일': ('ib-edit', {'id': 'i1'}, '#ib-text', F('inbox', 'i1') + ".text='상대'", RM('inbox', 'i1'), get('inbox', 'i1', 'text')),
    '카테고리': ('cat-edit', {'id': 'c1'}, '#ct-name', F('inboxCats', 'c1') + ".name='상대'", RM('inboxCats', 'c1'), get('inboxCats', 'c1', 'name')),
    '데일리 그룹': ('rg-edit', {'id': 'rg1'}, '#rg-name', F('rtGroups', 'rg1') + ".name='상대'", RM('rtGroups', 'rg1'), get('rtGroups', 'rg1', 'name')),
    '목표 세부': ('goal-detail', {'id': 'g1', 'date': '2027-01-01'}, '#gd-title', D + ".goals[0].title='상대'", D + '.goals=[]', lambda o: next((g['title'] for d in o['days'] for g in d['goals'] if g['id'] == 'g1'), None)),
    '프로젝트 세부 목표': ('proj-subs', {'id': 'p1'}, '#ps-subs', F('projects', 'p1') + ".subs=[{id:'z',text:'상대',done:false}]", RM('projects', 'p1'), lambda o: next(('\n'.join(s['text'] for s in x['subs']) for x in o['projects']), None)),
    '연습곡 세부 목표': ('piece-subs', {'id': 'q1'}, '#ps-subs', F('pieces', 'q1') + ".subs=[{id:'z',text:'상대',done:false}]", RM('pieces', 'q1'), lambda o: next(('\n'.join(s['text'] for s in x['subs']) for x in o['pieces']), None)),
    '되면 하기': ('maybe-edit', {'id': 'b1'}, '#mb-title', F('maybe', 'b1') + ".title='상대'", RM('maybe', 'b1'), get('maybe', 'b1', 'title')),
    '기상 시각': ('wake-edit', {}, None, D + ".wake='05:30'", None, lambda o: o['days'][0]['wake']),
    '목표 고르기': ('goal-pick', {'date': '2027-01-01'}, '#gp-new-w', D + ".goals.push({id:'g9',title:'상대',cat:'prod',ref:{type:'custom',id:'g9'},done:false,subs:[]})", D + '.goals=[]', lambda o: '내 입력' if any(g['title'] == '내 입력' for g in o['days'][0]['goals']) else None),
}
MINE = '내 입력'


def fill(p, name):
    if name == '기상 시각': p.evaluate("()=>{const e=document.querySelector('#sheet-form [name=wake]');e.value='07:10'}"); return '07:10'
    p.fill(CASES[name][2], MINE); return MINE


def opened(p, name):
    act, data = CASES[name][:2]
    p.evaluate("([a,d])=>__T.act[a]({dataset:d})", [act, data]); return fill(p, name)


def inp(p, name): return p.evaluate("s=>{const e=document.querySelector(s);return e?e.value:null}", CASES[name][2] or '#sheet-form [name=wake]')
def submit(p): p.click('#sheet-form .sheet-foot button:not([type=button])'); idle(p)
def is_open(p): return p.evaluate("!document.querySelector('#sheet').hidden")
def cf(p): return p.evaluate("(()=>{const e=document.querySelector('#sheet-cf');return e?e.textContent:''})()")
def mutate(p, js): p.evaluate('()=>{%s;__T.save();__T.render()}' % js)
def pair(b, lease=False): e = Env(b, lease, json.dumps(SEED)); a = e.tab('#today', True); return e, a, e.tab('#today', False)
def takeover(a, r): a.close(); r.wait_for_function('__T.editor'); idle(r)


def t_transfer(b):
    for n, c in CASES.items():
        e, a, r = pair(b); want = opened(r, n); before = ls(r, KEY); submit(r)
        check(f'E1 {n}: 보기 전용에서 저장 → 창·입력 유지, 기록 그대로', is_open(r) and inp(r, n) == want and ls(r, KEY) == before and '보기 전용' in toast(r), toast(r))
        takeover(a, r); submit(r)
        check(f'E2 {n}: 편집권을 받은 뒤 저장 → 실제로 저장됨', c[5](stored(r)) == want and not is_open(r), [c[5](stored(r)), toast(r)])
        check(f'E2 {n}: 성공 안내', toast(r) and '않았' not in toast(r) and '못했' not in toast(r), toast(r)); e.close()


def t_conflict(b):
    for n, c in CASES.items():
        if not c[3]: continue
        e, a, r = pair(b); want = opened(r, n); mutate(a, c[3]); takeover(a, r); before = ls(r, KEY); submit(r); t = cf(r)
        check(f'E3 {n}: 다른 탭에서 수정 → 저장 안 함, 입력 유지, 지금 값 안내', ls(r, KEY) == before and inp(r, n) == want and ('상대' in t or '05:30' in t) and '저장하지 않았' in t and not toast(r), [t, toast(r)])
        r.click('[data-act=sheet-force]'); idle(r); o = stored(r)
        check(f'E4 {n}: [내 입력으로 저장] → 저장됨', c[5](o) == want and not is_open(r), c[5](o))
        if n == '목표 고르기': check('E4 목표 고르기: 다른 탭이 더한 목표도 남음', any(g['title'] == '상대' for g in o['days'][0]['goals']))
        e.close()
        e, a, r = pair(b); opened(r, n); mutate(a, c[3]); takeover(a, r); submit(r)
        r.click('[data-act=sheet-reload]'); idle(r); v = r.evaluate("document.querySelector('#sheet-form').innerHTML") + (inp(r, n) or '')
        check(f'E5 {n}: [최신 내용 열기] → 상대 값으로 다시 열림', is_open(r) and ('상대' in v or '05:30' in v) and not cf(r)); e.close()


def t_deleted(b):
    for n, c in CASES.items():
        if not c[4]: continue
        e, a, r = pair(b); want = opened(r, n); mutate(a, c[4]); takeover(a, r); before = ls(r, KEY); submit(r); t = cf(r)
        check(f'E6 {n}: 다른 탭에서 삭제 → 저장 안 함, 입력 유지, 안내', ls(r, KEY) == before and inp(r, n) == want and bool(t), [t, toast(r)])
        r.click('[data-act=sheet-force]'); idle(r)
        check(f'E7 {n}: 되살려서 저장', c[5](stored(r)) == want and not is_open(r), c[5](stored(r))); e.close()



AGAIN = lambda js: js.replace('상대', '또 바뀜').replace('05:30', '05:40').replace("'g9'", "'g8'").replace("'z'", "'z2'")
LISTS = ('tasks', 'projects', 'pieces', 'memos', 'routines', 'maybe', 'days', 'inbox', 'inboxCats', 'rtGroups')


def t_recheck(b):
    """충돌 안내를 띄운 뒤 상태가 또 바뀌면, 강제 저장은 덮어쓰지 않고 최신 상태로 다시 묻는다"""
    def other(e, r, js):  # 안내가 떠 있는 동안 다른 탭이 편집권을 가져가 고치고 돌려줌
        a = e.tab('#today', False); a.evaluate('__T.force()'); a.wait_for_function('__T.editor'); r.wait_for_function('!__T.editor'); idle(a)
        mutate(a, js); takeover(a, r)

    def force(r): r.click('[data-act=sheet-force]'); idle(r)

    for n, c in CASES.items():
        again = '05:40' if n == '기상 시각' else '또 바뀜'
        if c[3]:
            e, a, r = pair(b); want = opened(r, n); mutate(a, c[3]); takeover(a, r); submit(r); other(e, r, AGAIN(c[3])); before = ls(r, KEY); force(r); t = cf(r)
            check(f'E17 {n}: 안내 뒤 또 수정 → 덮지 않고 최신 값으로 다시 확인, 입력 유지', ls(r, KEY) == before and again in t and inp(r, n) == want, t)
            if t: force(r)
            check(f'E17 {n}: 다시 확인한 뒤 강제 저장 → 저장됨', c[5](stored(r)) == want and not is_open(r)); e.close()
        if c[3] and c[4] and n != '목표 고르기':
            e, a, r = pair(b); want = opened(r, n); mutate(a, c[3]); takeover(a, r); submit(r); other(e, r, c[4]); before = ls(r, KEY); force(r); t = cf(r)
            check(f'E18 {n}: 안내 뒤 삭제 → 되살리지 않고 삭제됐다고 다시 확인, 입력 유지', ls(r, KEY) == before and inp(r, n) == want and '삭제' in t, t)
            if t: force(r)
            check(f'E18 {n}: 다시 확인한 뒤 강제 저장 → 저장됨', c[5](stored(r)) == want and not is_open(r)); e.close()
        if c[4]:
            e, a, r = pair(b); want = opened(r, n); bak = {k: v for k, v in stored(r).items() if k in LISTS}; mutate(a, c[4]); takeover(a, r); submit(r)
            other(e, r, 'Object.assign(__T.S,%s)%s' % (json.dumps(bak, ensure_ascii=False), ';' + AGAIN(c[3]) if c[3] else '')); before = ls(r, KEY); force(r); t = cf(r)
            check(f'E19 {n}: 삭제 안내 뒤 복원(+수정) → 덮지 않고 최신 값으로 다시 확인, 입력 유지', ls(r, KEY) == before and inp(r, n) == want and (again in t or not c[3] and bool(t)), t)
            if t: force(r)
            o = stored(r); check(f'E19 {n}: 다시 확인한 뒤 강제 저장 → 저장되고 중복 없음', c[5](o) == want and all(len(o[k]) == len(bak[k]) for k in LISTS) and not is_open(r)); e.close()
    # 열 때와 똑같이 복원돼도 안내한 상태(삭제됨)와 다르므로 한 번 더 묻는다
    e, a, r = pair(b); opened(r, '메모'); bak = stored(r)['memos']; mutate(a, RM('memos', 'm1')); takeover(a, r); submit(r); other(e, r, '__T.S.memos=' + json.dumps(bak)); force(r)
    check('E20 원래 내용 그대로 복원 → 빈 안내가 아니라 이유를 알리고 다시 확인', '다시' in cf(r) and '같은 내용' in cf(r) and memo(r) == '원래 메모', cf(r)); e.close()
    # 편집권이 그대로인 채 저장소만 바뀐 경우(예전 버전 탭), 연속 변경
    e, a, r = pair(b); opened(r, '메모'); mutate(a, F('memos', 'm1') + ".body='상대'"); takeover(a, r); submit(r)
    for i in (1, 2, 3):
        r.evaluate("([k,v])=>{const o=JSON.parse(localStorage.getItem(k));o.memos[0].body=v;localStorage.setItem(k,JSON.stringify(o))}", [KEY, f'변경{i}']); force(r)
        check(f'E21 연속 변경 {i}회째: 매번 최신 값으로 다시 확인', memo(r) == f'변경{i}' and f'변경{i}' in cf(r) and inp(r, '메모') == MINE, cf(r))
    r.evaluate("([k])=>{const o=JSON.parse(localStorage.getItem(k));o.tasks[0].title='딴 변경';localStorage.setItem(k,JSON.stringify(o))}", [KEY]); force(r)
    check('E21 상관없는 기록만 바뀌면 다시 묻지 않고 저장, 둘 다 남음', memo(r) == MINE and stored(r)['tasks'][0]['title'] == '딴 변경' and not is_open(r), cf(r)); e.close()


def memo(p): return stored(p)['memos'][0]['body']


def t_mixed(b):
    for lease in (False, True):
        m = '임대' if lease else '잠금'
        e, a, r = pair(b, lease); opened(r, '프로젝트')
        mutate(a, F('memos', 'm1') + ".body='딴 기록';" + F('projects', 'p1') + '.subs[0].done=false')
        r.evaluate('__T.force()'); r.wait_for_function('__T.editor'); idle(r); submit(r); o = stored(r)
        check(f'E8[{m}] 이 창과 상관없는 변경은 충돌이 아니고 둘 다 남음', o['projects'][0]['name'] == MINE and o['memos'][0]['body'] == '딴 기록' and o['projects'][0]['subs'][0]['done'] is False, toast(r)); e.close()
    # 예전 버전 탭이 localStorage에 직접 씀 → 최신 기록 위에 저장
    direct = "k=>{const o=JSON.parse(localStorage.getItem(k));%s;localStorage.setItem(k,JSON.stringify(o))}"
    e = Env(b, False, json.dumps(SEED)); a = e.tab('#today', True); opened(a, '메모'); a.evaluate(direct % "o.tasks[0].title='직접 쓴 것'", KEY); submit(a); o = stored(a)
    check('E9 편집 중 다른 기록이 직접 바뀜 → 둘 다 저장', o['memos'][0]['body'] == MINE and o['tasks'][0]['title'] == '직접 쓴 것' and '메모를 저장했어요' in toast(a), toast(a)); e.close()
    e = Env(b, False, json.dumps(SEED)); a = e.tab('#today', True); opened(a, '메모'); a.evaluate(direct % "o.memos[0].body='상대'", KEY); submit(a)
    check('E9 편집 중 같은 기록이 직접 바뀜 → 충돌 안내, 상대 기록 보존', stored(a)['memos'][0]['body'] == '상대' and '상대' in cf(a) and inp(a, '메모') == MINE); e.close()
    # 새 항목 창
    e, a, r = pair(b); r.evaluate("__T.act['new-task']({dataset:{}})"); r.fill('#f-title', '새 일정'); mutate(a, F('tasks', 't1') + ".title='상대'"); takeover(a, r); submit(r)
    check('E10 새 항목 창: 넘겨받은 뒤 추가되고 상대 변경도 남음', [t['title'] for t in stored(r)['tasks']] == ['상대', '새 일정']); e.close()
    # 되살리기 중 입력이 잘못되면 되살린 것도 남지 않는다
    e, a, r = pair(b); opened(r, '프로젝트'); r.fill('#f-name', ''); mutate(a, RM('projects', 'p1')); takeover(a, r); submit(r); r.click('[data-act=sheet-force]'); idle(r)
    check('E11 되살리기 중 입력 오류 → 저장·되살림 없음, 창 유지', is_open(r) and not stored(r)['projects'] and r.evaluate('__T.S.projects.length') == 0); e.close()
    # 저장 공간 부족
    e = Env(b, False, json.dumps(SEED)); a = e.tab('#today', True); opened(a, '메모')
    a.evaluate("k=>{const o=Storage.prototype.setItem;Storage.prototype.setItem=function(x,v){if(x===k)throw new DOMException('q','QuotaExceededError');return o.call(this,x,v)}}", KEY); submit(a)
    check('E12 저장 공간 부족 → 성공 안내 대신 실패 안내, 내용은 이 탭에 남음', '저장하지 못했' in toast(a) and '저장 실패' in a.inner_text('#alerts') and MINE in a.evaluate('__T.exp()'), toast(a)); e.close()
    # 입력 창이 아닌 저장도 실제 결과대로 안내
    e = Env(b, False, json.dumps(SEED)); a = e.tab('#today', True); a.evaluate(direct % "o.tasks[0].title='상대'", KEY)
    a.evaluate("__T.act['memo-del']({dataset:{id:'m1'}})"); idle(a)
    check('E13 저장되지 않은 삭제: 성공·되돌리기 안내를 띄우지 않음', '저장하지 않았' in toast(a) and '되돌리기' not in toast(a) and len(stored(a)['memos']) == 1, toast(a)); e.close()
    # 하루 마치기
    e, a, r = pair(b); r.evaluate("__T.act['close-day']({dataset:{}})"); mutate(a, "__T.S.curDay='2027-01-02'"); takeover(a, r); before = ls(r, KEY); submit(r)
    check('E14 하루 마치기: 다른 탭이 이미 넘겼으면 다시 넘기지 않음', stored(r)['curDay'] == '2027-01-02' and ls(r, KEY) == before and bool(cf(r)) and not r.query_selector('[data-act=sheet-force]')); e.close()
    e, a, r = pair(b); r.evaluate("__T.act['close-day']({dataset:{}})"); takeover(a, r); submit(r); o = stored(r)
    check('E14 하루 마치기: 넘겨받은 뒤 정상 동작, 목표 이월', o['curDay'] == '2027-01-02' and any(d['id'] == '2027-01-02' and d['goals'][0]['title'] == '원래 목표' for d in o['days'])); e.close()
    # 반복 일정 회차
    s = json.loads(json.dumps(SEED)); s['series'] = [{'id': 'z', 'mode': 'daily', 'days': [], 'start': '2027-01-01', 'until': '2027-01-03', 'through': '2027-01-03', 'skip': [], 'tpl': {'title': '반복', 'cat': 'prod', 'time': '', 'timeEnd': '', 'note': '', 'color': ''}}]
    s['tasks'] = [{'id': f'z_2027-01-0{i}', 'title': '반복', 'cat': 'prod', 'date': f'2027-01-0{i}', 'time': '', 'status': 'todo', 'note': '', 'doneAt': '', 'seriesId': 'z', 'repeat': 'daily', 'repeatUntil': '2027-01-03'} for i in (1, 2, 3)]
    e = Env(b, False, json.dumps(s)); a = e.tab('#today', True); r = e.tab('#today', False); r.evaluate("__T.act['edit-task']({dataset:{id:'z_2027-01-02'}})"); r.fill('#f-title', MINE); r.check('#f-scope-after', force=True); takeover(a, r); submit(r)
    check('E15 반복 일정 “이 날 이후”: 넘겨받은 뒤에도 해당 회차만 바뀜', [t['title'] for t in stored(r)['tasks']] == ['반복', MINE, MINE], toast(r)); e.close()


def t_timer_log(b):
    # 타이머에서 연 연습 기록: 다른 탭이 이미 기록하고 초기화했으면 두 번 기록하지 않는다
    s = json.loads(json.dumps(SEED)); s['timer'] = {'mode': 'sw', 'running': False, 'startedAt': 0, 'acc': 600000, 'banked': 0, 'round': 1, 'phase': 'focus', 'tgt': {'kind': 'piece', 'id': 'q1'}, 'pieceId': 'q1'}
    for other in (False, True):
        e = Env(b, False, json.dumps(s)); a = e.tab('#piano', True); a.evaluate("__T.act['t-finish']({dataset:{}})"); r = e.tab('#piano', False)
        r.evaluate('__T.force()'); r.wait_for_function('__T.editor'); a.wait_for_function('!__T.editor')
        if other: mutate(r, "__T.S.pieces[0].logs.push({id:'l',date:'2027-01-01',sec:600,bpm:0,text:''});__T.S.timer.acc=0")
        takeover(r, a); submit(a); o = stored(a)
        if other: check('E16 다른 탭이 이미 기록한 타이머 → 두 번 기록하지 않고 안내', len(o['pieces'][0]['logs']) == 1 and '타이머' in cf(a), cf(a))
        else: check('E16 타이머가 그대로면 한 번 기록되고 초기화', len(o['pieces'][0]['logs']) == 1 and o['timer']['acc'] == 0, toast(a))
        e.close()


if __name__ == '__main__': main((t_transfer, t_conflict, t_deleted, t_recheck, t_mixed, t_timer_log))
