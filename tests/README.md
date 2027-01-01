# 테스트

로컬 전용입니다. 실제 사용자 데이터·실제 Firebase에 연결하지 않습니다.

준비: Node.js와 Python의 Playwright, Chrome 또는 Chromium. 경로가 다르면 `CHROME=/경로/chrome`, 전역 설치한 Node Playwright는 `NODE_PATH=$(npm root -g)`.

    sh tests/run_all.sh            # 전부 (약 4분). 마지막에 묶음별 결과
    sh tests/run_all.sh 다른.html  # 다른 버전 검사

| 파일 | 내용 |
|---|---|
| `run.js` | 기본 55개: 여러 탭, 저장 실패, 보관본, 백업, 클라우드 용량 |
| `reg.js` | 회귀 R1~R12. `node reg.js ../index.html R2`처럼 하나만 실행 가능 |
| `tab_guard.py` | 보기 전용 탭의 메모·할 일 입력 보호, 편집권 상실 처리, 임대 만료 |
| `edit_sheets.py` | 수정 창 15종 × 편집권 이전·다른 탭의 수정·삭제 |
| `edit-transfer.js`, `PR4-memo-test.js` | 수정 창 저장 누락·메모 초안 덮어쓰기 재현(고친 뒤 통과) |
| `PR4-repro.js` | 출력 비교용 진단. 합격 판정이 없어 `run_all.sh`에는 넣지 않음 |

## R2의 기대값
저장을 막는 시점에 따라 데이터가 남는 곳이 다릅니다.
- 입력란에 적은 것(할 일·메모·수정 창): 기록을 바꾸기 **전에** 막는다 → 입력란에 그대로 남고, 미저장 보관본은 생기지 않는다.
- 바로 바뀌는 것(목표 체크 등): 기록을 바꾼 **뒤** 저장이 막힌다 → '저장 못 한 변경' 안내와 자동 보관본(unsaved)으로 남는다.

## 시간에 기대지 않기
임대 방식은 8초 만료입니다. `tab_guard.py`는 2초 확인 타이머와 `Date.now`를 함께 멈추고 시계를 직접 넘깁니다. `TAB_GUARD_DELAY=9000`으로 단계마다 실제 9초를 기다려도 결과가 같아야 합니다.
`reg.js`의 R3·R5는 실제 시간으로 만료를 확인하는 묶음이라 컴퓨터가 몹시 바쁘면 느려질 수 있습니다.
