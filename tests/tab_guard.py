"""보기 전용 탭의 입력 보호와 편집권 상실 처리 회귀 테스트.

실행:  python3 tests/tab_guard.py [index.html 경로]
필요:  pip install playwright, Chrome (CHROME 환경 변수로 경로 지정 가능)

실제 사용자 데이터·네트워크를 쓰지 않는다. http://localhost 요청을 가로채 파일을 돌려주고 나머지는 모두 끊는다.
시간에 기대지 않는다: 임대(lease) 방식에서는 확인 타이머와 Date.now를 모두 멈추고, 테스트가 시계와 확인을 직접 움직인다.
(타이머만 멈추면 실제로 8초가 지났을 때 새로 연 탭이 임대가 만료된 것으로 보고 편집 탭이 된다.)
TAB_GUARD_DELAY=9000 처럼 주면 단계마다 그만큼 실제로 기다린다. 결과가 같아야 한다.
그래서 '편집권을 잃는 순간의 저장'과 '이미 잃은 뒤의 저장'이 실행 시점에 따라 섞이지 않는다.
"""
import json, os, sys
from playwright.sync_api import sync_playwright

HTML = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), '..', 'index.html')
SRC = open(HTML, encoding='utf-8').read()
ANCHOR = '/* ---------- 시작 ---------- */'
assert SRC.count(ANCHOR) == 1
SRC = SRC.replace(ANCHOR, '''window.__T={get S(){return S},get editor(){return tabEditor},get started(){return tabStarted},
get unsaved(){return unsavedStr},get last(){return lastRaw},get snaps(){return snapCache.map(function(x){return {reason:x.reason,str:x.str}})},
idle:function(){return snapChain},save:save,render:render,persist:persistMain,id:TAB_ID,ho:function(){return handoverBlock()},today:today,act:ACT,exp:exportText,imp:importText,force:forceEdit};
''' + ANCHOR)
URL = 'http://localhost/index.html'
KEY, DRAFT, LEASE = 'studio-log-v1', 'studio-log-draft', 'studio-log-editor-lease'
# 임대 방식: Web Locks를 없애고 2초마다 도는 임대 확인을 멈춘다(처음 한 번은 앱이 직접 실행한다)
LEASE_INIT = '''Object.defineProperty(Navigator.prototype,'locks',{configurable:true,get(){return undefined}});
(()=>{const si=window.setInterval;window.setInterval=(f,ms,...a)=>{if(ms===2000){window.__tick=f;return 0}return si(f,ms,...a)};
Date.now=()=>1800000000000+(+localStorage.getItem('__clock')||0)})();'''
DELAY = int(os.environ.get('TAB_GUARD_DELAY', '0'))
RES = []


def check(name, ok, detail=''):
    RES.append((name, bool(ok)))
    print('PASS' if ok else 'FAIL', name, '' if ok else '→ ' + str(detail)[:300], flush=True)


class Env:
    def __init__(self, b, lease=False, seed=None):
        self.ctx = b.new_context(viewport={'width': 1100, 'height': 900})
        self.ctx.route('**/*', lambda r: r.fulfill(body=SRC, content_type='text/html; charset=utf-8')
                       if r.request.url.startswith(URL) else r.abort())
        if lease: self.ctx.add_init_script(LEASE_INIT)
        self.errs = []
        self.ctx.add_init_script("if(!localStorage.getItem('studio-log-memotab'))localStorage.setItem('studio-log-memotab','memo')")
        if seed: self.ctx.add_init_script("if(!localStorage.getItem('%s'))localStorage.setItem('%s',%s)" % (KEY, KEY, json.dumps(seed)))

    def tab(self, hash='#memo', editor=None):
        p = self.ctx.new_page()
        p.on('pageerror', lambda e: self.errs.append(str(e)))
        p.goto(URL + hash)
        p.wait_for_function('window.__T&&__T.started')
        if editor is not None: assert p.evaluate('__T.editor') is editor, 'editor=%s' % p.evaluate('__T.editor')
        idle(p)
        if DELAY: p.wait_for_timeout(DELAY)
        return p

    def close(self):
        check('  └ 페이지 오류 없음', not self.errs, self.errs); self.ctx.close()


def idle(p): p.evaluate('__T.idle()'); p.evaluate('new Promise(r=>setTimeout(r,0))')
def ls(p, k): return p.evaluate('k=>localStorage.getItem(k)', k)
def stored(p): return json.loads(ls(p, KEY))
def memos(p): return [m['body'] for m in stored(p)['memos']]
def goals(p): return [g['title'] for d in stored(p)['days'] for g in d['goals']]
def toast(p): return p.evaluate("(()=>{const t=document.querySelector('#toast');return t.hidden?'':t.textContent})()")
def val(p, s): return p.evaluate('s=>{const e=document.querySelector(s);return e?e.value:null}', s)
def unsaved_n(p): return p.evaluate("__T.snaps.filter(x=>x.reason==='unsaved').length")
def banner(p): return '저장 못 한 변경' in p.inner_text('#alerts')
def lose_lease(p): p.evaluate("k=>localStorage.setItem(k,JSON.stringify({id:'other-tab',t:Date.now()}))", LEASE)  # 같은 탭에서 쓰면 storage 이벤트가 없다


SAVE = {'저장 버튼': lambda p: p.click('#mm-quick button'),
        'Ctrl+Enter': lambda p: p.press('#mm-new', 'Control+Enter'),
        'Command+Enter': lambda p: p.press('#mm-new', 'Meta+Enter')}
GA = "[data-addgoal=prod]"
GADD = {'추가 버튼': lambda p: p.click('.g-add.prod [data-act=goal-add]'), 'Enter': lambda p: p.press(GA, 'Enter')}


def t_memo_readonly(b):
    for lease in (False, True):
        m = '임대' if lease else '잠금'
        e = Env(b, lease); a = e.tab(editor=True); a.fill('#mm-new', '편집 탭 초안')
        r = e.tab(editor=False)
        check(f'1-a[{m}] 보기 전용 입력이 편집 탭 초안을 덮어쓰지 않음', (r.fill('#mm-new', '보기 전용 초안'), ls(r, DRAFT))[1] == '편집 탭 초안', ls(r, DRAFT))
        r.fill('#mm-new', ''); check(f'1-a[{m}] 보기 전용에서 지워도 편집 탭 초안 유지', ls(r, DRAFT) == '편집 탭 초안', ls(r, DRAFT))
        r.fill('#mm-new', '보기 전용 초안'); before = ls(r, KEY)
        for n, f in SAVE.items():
            if not val(r, '#mm-new'): r.fill('#mm-new', '보기 전용 초안')
            f(r); idle(r)
            check(f'1-b[{m}] {n}: 입력·양쪽 초안·기록 그대로', val(r, '#mm-new') == '보기 전용 초안' and ls(r, DRAFT) == '편집 탭 초안' and ls(r, KEY) == before, [val(r, '#mm-new'), ls(r, DRAFT)])
            check(f'1-b[{m}] {n}: 보기 전용 안내', '보기 전용' in toast(r), toast(r))
        r.reload(); r.wait_for_function('window.__T&&__T.started')
        check(f'1-c[{m}] 보기 전용 탭을 새로고침해도 그 탭 초안 유지', val(r, '#mm-new') == '보기 전용 초안', val(r, '#mm-new'))
        a.reload(); a.wait_for_function('window.__T&&__T.started')
        check(f'1-c[{m}] 편집 탭을 새로고침해도 자기 초안을 되찾음', '편집 탭 초안' in val(a, '#mm-new'), val(a, '#mm-new'))
        e.close()


def t_memo_promote(b):
    e = Env(b); a = e.tab(editor=True); a.fill('#mm-new', '가 탭 초안')
    r = e.tab(editor=False); r.fill('#mm-new', '나 탭 초안'); a.close()
    r.wait_for_function('__T.editor'); idle(r); v = val(r, '#mm-new')
    check('1-d 편집 탭이 닫혀 넘겨받으면 두 초안 모두 남음', '가 탭 초안' in v and '나 탭 초안' in v, v)
    check('1-d 넘겨받은 초안이 기기에도 저장됨', ls(r, DRAFT) == v, ls(r, DRAFT))
    r.press('#mm-new', 'Control+Enter'); idle(r)
    check('1-d 넘겨받은 뒤 저장하면 기록되고 초안 비움', memos(r)[-1] == v and val(r, '#mm-new') == '' and not ls(r, DRAFT), [memos(r), val(r, '#mm-new')])
    r.reload(); r.wait_for_function('window.__T&&__T.started'); check('1-d 저장한 초안이 새로고침 뒤 되살아나지 않음', val(r, '#mm-new') == '', val(r, '#mm-new'))
    e.close()
    e = Env(b); a = e.tab(editor=True); a.fill('#mm-new', '같은 초안'); r = e.tab(editor=False)
    r.click('[data-act=take-edit]'); r.wait_for_function('__T.editor'); idle(r)
    check('1-e 편집 넘겨받기: 편집 탭 초안이 따라옴', val(r, '#mm-new') == '같은 초안', val(r, '#mm-new'))
    check('1-e 넘겨준 탭에도 입력이 남음', val(a, '#mm-new') == '같은 초안' and not a.evaluate('__T.editor'), val(a, '#mm-new'))
    a.click('[data-act=take-edit]'); a.wait_for_function('__T.editor'); idle(a)
    check('1-e 되받아도 같은 초안이 두 번 겹치지 않음', val(a, '#mm-new') == '같은 초안', val(a, '#mm-new'))
    e.close()


def t_memo_lost_moment(b):
    for n, f in SAVE.items():
        e = Env(b, True); a = e.tab(editor=True); a.fill('#mm-new', '순간 메모'); before = ls(a, KEY); lose_lease(a); f(a); idle(a)
        check(f'1-f 편집권을 잃는 순간 {n}: 입력·초안 유지, 기록 안 덮음', val(a, '#mm-new') == '순간 메모' and ls(a, KEY) == before and not a.evaluate('__T.editor'), val(a, '#mm-new'))
        a.reload(); a.wait_for_function('window.__T&&__T.started'); check(f'1-f {n}: 새로고침 뒤에도 초안 유지', val(a, '#mm-new') == '순간 메모', val(a, '#mm-new'))
        e.close()
    e = Env(b); a = e.tab(editor=True); a.fill('#mm-new', '충돌 메모')
    a.evaluate("k=>{const o=JSON.parse(localStorage.getItem(k));o.memos.push({id:'x',title:'',body:'다른 탭 메모',pin:false,created:'',updated:''});localStorage.setItem(k,JSON.stringify(o))}", KEY)
    a.press('#mm-new', 'Control+Enter'); idle(a)
    check('1-g 다른 탭이 먼저 저장: 입력 유지, 상대 기록 보존', val(a, '#mm-new') == '충돌 메모' and memos(a) == ['다른 탭 메모'], [val(a, '#mm-new'), memos(a)])
    a.press('#mm-new', 'Control+Enter'); idle(a)
    check('1-g 한 번 더 저장하면 둘 다 기록됨', memos(a) == ['다른 탭 메모', '충돌 메모'] and val(a, '#mm-new') == '', memos(a)); e.close()


def t_goal(b):
    for lease in (False, True):
        m = '임대' if lease else '잠금'
        e = Env(b, lease); a = e.tab('#today', True); r = e.tab('#today', False); before = ls(r, KEY)
        for n, f in GADD.items():
            r.fill(GA, '보기 전용 할 일'); f(r); idle(r)
            check(f'2-a[{m}] {n}: 입력 유지·기록 그대로·안내', val(r, GA) == '보기 전용 할 일' and ls(r, KEY) == before and '보기 전용' in toast(r), [val(r, GA), toast(r)])
        a.fill(GA, '편집 탭 할 일'); a.press(GA, 'Enter'); r.wait_for_function("__T.S.days.some(d=>d.goals.some(g=>g.title==='편집 탭 할 일'))")
        check(f'2-b[{m}] 편집 탭 저장을 따라 다시 그려도 입력 유지', val(r, GA) == '보기 전용 할 일', val(r, GA))
        r.click('[data-act=take-edit]'); r.wait_for_function('__T.editor'); idle(r)
        check(f'2-c[{m}] 편집권을 받은 뒤에도 입력 유지', val(r, GA) == '보기 전용 할 일', val(r, GA))
        r.press(GA, 'Enter'); idle(r)
        check(f'2-c[{m}] 이제 추가되고 입력란 비움', goals(r) == ['편집 탭 할 일', '보기 전용 할 일'] and val(r, GA) == '', goals(r)); e.close()
    for n, f in GADD.items():
        e = Env(b, True); a = e.tab('#today', True); a.fill(GA, '순간 할 일'); before = ls(a, KEY); lose_lease(a); f(a); idle(a)
        check(f'2-d 편집권을 잃는 순간 {n}: 입력 유지', val(a, GA) == '순간 할 일' and ls(a, KEY) == before and not a.evaluate('__T.editor'), val(a, GA)); e.close()
    e = Env(b); a = e.tab('#today', True); r = e.tab('#today', False); r.fill(GA, '날짜 넘김')
    a.evaluate("(()=>{const d=new Date(__T.today()+'T12:00:00');d.setDate(d.getDate()+1);__T.S.curDay=d.toISOString().slice(0,10);__T.save()})()")
    r.wait_for_function("d=>__T.today()===d", arg=a.evaluate('__T.today()')); idle(r)
    check('2-e 편집 탭이 하루를 넘겨도 적던 할 일 유지', val(r, GA) == '날짜 넘김', val(r, GA)); e.close()


MUT = "t=>{__T.S.memos.push({id:t,title:'',body:t,pin:false,created:'',updated:''});__T.save();__T.render()}"


def t_r2(b):
    for rep in range(5):
        e = Env(b, True); a = e.tab('#today', True); before = ls(a, KEY); lose_lease(a)
        a.evaluate(MUT, '첫 변경'); idle(a); u = a.evaluate('__T.unsaved')
        check(f'3-a#{rep+1} 잃는 순간의 저장: 안내 표시·보관본 1개·내용 보존', banner(a) and unsaved_n(a) == 1 and '첫 변경' in u and '첫 변경' in a.evaluate("__T.snaps.filter(x=>x.reason==='unsaved')[0].str"), [banner(a), unsaved_n(a)])
        check(f'3-a#{rep+1} 기록은 안 덮고 보기 전용으로', ls(a, KEY) == before and not a.evaluate('__T.editor'))
        a.evaluate(MUT, '둘째 변경'); idle(a)
        check(f'3-b#{rep+1} 이미 잃은 뒤의 저장: 되돌림·앞 안내와 보관본 그대로', a.evaluate('__T.unsaved') == u and unsaved_n(a) == 1 and not a.evaluate('__T.S.memos.length') and ls(a, KEY) == before and '보기 전용' in toast(a), [unsaved_n(a), toast(a)])
        e.close()
    e = Env(b, True); a = e.tab('#today', True); lose_lease(a)
    a.evaluate("__T.persist()"); idle(a)
    check('3-c 바꾼 게 없으면 잃어도 안내·보관본 없음', not banner(a) and unsaved_n(a) == 0 and not a.evaluate('__T.editor'), unsaved_n(a)); e.close()
    e = Env(b); e.tab('#today', True); r = e.tab('#today', False); r.evaluate(MUT, '처음부터 보기 전용'); idle(r)
    check('3-d 처음부터 보기 전용: 되돌리고 미저장 안내 없음', not banner(r) and unsaved_n(r) == 0 and not r.evaluate('__T.S.memos.length')); e.close()
    # 같은 기록이지만 글자 순서·빈 항목이 다른 저장본(가져온 기록, 예전 버전)
    e = Env(b); a = e.tab('#today', True); a.evaluate("k=>{const o=JSON.parse(localStorage.getItem(k)),n={};Object.keys(o).reverse().forEach(x=>n[x]=o[x]);localStorage.setItem(k,JSON.stringify(n))}", KEY)
    a.reload(); a.wait_for_function('window.__T&&__T.started'); idle(a); r = e.tab('#today', False); r.evaluate('__T.force()'); r.wait_for_function('__T.editor'); a.wait_for_function('!__T.editor'); idle(a)
    check('3-e 내용이 같고 글자 순서만 다르면 미저장으로 치지 않음', not banner(a) and unsaved_n(a) == 0, unsaved_n(a)); e.close()
    # 충돌 직후 임대까지 잃음: 첫 미저장 내용이 저장된 기록으로 덮이면 안 된다
    e = Env(b, True); a = e.tab('#today', True); lose = ls(a, KEY)
    a.evaluate("k=>{const o=JSON.parse(localStorage.getItem(k)),n={};Object.keys(o).reverse().forEach(x=>n[x]=o[x]);n.memos=[{id:'x',title:'',body:'상대 메모',pin:false,created:'',updated:''}];localStorage.setItem(k,JSON.stringify(n))}", KEY)
    a.evaluate(MUT, '내 변경'); lose_lease(a); a.evaluate('__T.persist()'); idle(a)
    check('3-f 충돌 뒤 권한 상실: 내 변경 보존·보관본 1개', '내 변경' in a.evaluate('__T.unsaved') and unsaved_n(a) == 1, [unsaved_n(a), '내 변경' in a.evaluate('__T.unsaved')]); e.close()


def t_lease_expiry(b):
    e = Env(b, True); a = e.tab('#today', True); r = e.tab('#today', False)
    clock = lambda ms: r.evaluate("v=>localStorage.setItem('__clock',v)", str(ms))
    clock(8000); r.evaluate('__tick()')
    check('5-a 임대 8.000초: 아직 만료 아님', not r.evaluate('__T.editor') and a.evaluate('__T.editor'))
    a.evaluate('__tick()'); clock(16000); r.evaluate('__tick()')
    check('5-b 편집 탭이 갱신하면 다시 8초', not r.evaluate('__T.editor'))
    clock(16001); r.evaluate('__tick()'); idle(r)
    check('5-c 8초를 넘기면 기다리던 탭이 편집 탭', r.evaluate('__T.editor'))
    a.evaluate('__tick()'); check('5-d 원래 탭은 보기 전용, 편집 탭은 하나', not a.evaluate('__T.editor') and r.evaluate('__T.editor')); e.close()


def t_basic(b):
    e = Env(b); a = e.tab(editor=True)
    for i, (n, f) in enumerate(SAVE.items()):
        a.fill('#mm-new', f'메모{i}'); d = ls(a, DRAFT); f(a); idle(a)
        check(f'4-a 편집 탭 {n}: 저장되고 입력·초안 비움', memos(a)[-1] == f'메모{i}' and d == f'메모{i}' and val(a, '#mm-new') == '' and not ls(a, DRAFT), memos(a))
    a.fill('#mm-new', '새로고침 초안'); a.reload(); a.wait_for_function('window.__T&&__T.started'); check('4-b 편집 탭 초안 새로고침 유지', val(a, '#mm-new') == '새로고침 초안')
    a.evaluate("location.hash='#today'"); a.wait_for_selector(GA); a.evaluate("location.hash='#memo'"); a.wait_for_selector('#mm-new'); check('4-b 화면을 옮겼다 와도 초안 유지', val(a, '#mm-new') == '새로고침 초안')
    a.evaluate("location.hash='#today'"); a.wait_for_selector(GA)
    for n, f in GADD.items(): a.fill(GA, '할 일 ' + n); f(a)
    check('4-c 편집 탭 할 일 추가', goals(a) == ['할 일 추가 버튼', '할 일 Enter'] and val(a, GA) == '', goals(a))
    a.fill(GA, '할 일 Enter'); a.press(GA, 'Enter'); check('4-c 같은 이름은 막고 입력 유지', len(goals(a)) == 2 and val(a, GA) == '할 일 Enter')
    x = a.evaluate('__T.exp()'); a.evaluate('t=>__T.imp(t)', x); idle(a); check('4-d 백업 내보내기→불러오기', goals(a) == ['할 일 추가 버튼', '할 일 Enter'] and len(memos(a)) == 3)
    e.close()
    e = Env(b); a = e.tab(editor=True); a.fill('#mm-new', '용량 초과 메모')
    a.evaluate("k=>{const o=Storage.prototype.setItem;Storage.prototype.setItem=function(x,v){if(x===k)throw new DOMException('q','QuotaExceededError');return o.call(this,x,v)}}", KEY)
    a.press('#mm-new', 'Control+Enter'); idle(a)
    check('4-e 저장 공간 부족: 경고·실패 안내, 메모는 이 탭 기록에 남음', '저장 실패' in a.inner_text('#alerts') and '저장하지 못했' in toast(a) and '용량 초과 메모' in a.evaluate('__T.exp()'), toast(a)); e.close()


def main(tests):
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox'])
        for t in tests:
            print('==', t.__name__)
            try: t(b)
            except Exception as x: check(t.__name__ + ' 끝까지 실행', False, str(x).split('Call log')[0])
        b.close()
    bad = [n for n, ok in RES if not ok]
    print(f'\n{len(RES)-len(bad)}/{len(RES)} 통과'); sys.exit(1 if bad else 0)


if __name__ == '__main__':
    main((t_memo_readonly, t_memo_promote, t_memo_lost_moment, t_goal, t_r2, t_lease_expiry, t_basic))
