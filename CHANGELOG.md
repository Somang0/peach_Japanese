# Changelog

## v9-debug
- 사용자 제공 통합 한자 JSON 정규화: 2,141행 → 빈 항목 4개 제거 + `真` 중복 제거 → 고유 2,136자
- 원본 `no` 1~2,136 연속성 및 중복 검증
- N5 103 / N4 181 / N3 324 / N2 415 / N1 1,113 학습 분포를 로컬 데이터에서 직접 검증
- `PEACH_DATA.kanjiSources.jouyou` 오타를 앱이 실제 사용하는 `joyo`로 수정
- `kanji-integrated.json`을 앱에 번들링해 상용한자 기본 뜻·음독·훈독을 오프라인/원격 실패 상황에서도 사용
- 상단/모바일 빠른 다크모드 토글 추가 및 다크모드 대비 보강
- v8 → v9 localStorage 자동 마이그레이션
- PWA cache name 및 CSS/JS cache-buster를 v9-debug로 변경
- v8 IndexedDB의 기존 `joyo` 캐시와 충돌하지 않도록 v9 전용 `joyo-v9-integrated` 캐시 키 사용
- 서비스워커 앱 셸에 `kanji-integrated.json` 추가
- JS 문법, JSON 파싱, 스타터/단어/문법/가나 중복 검사를 다시 수행
- 헤드리스 Chromium DOM 테스트로 2,136 검증, 레벨별 개수, 검색/상세, 다크모드, 모바일 UI 확인


## v8-debug
- 손상된 localStorage/백업 데이터 자동 복구 및 정규화
- 상용한자 원격 로딩 timeout + 2,136자 데이터 검증 + 재시도 UI
- 렌더링 오류 복구 화면 추가
- SRS 복습 세션 기록명이 `오늘 학습`으로 저장되던 버그 수정
- 빈 퀴즈 세션 방지
- 한자 검색 IME 입력 안정화
- 모바일 직접 쓰기 pointer/touch 충돌 개선
- PWA 핵심 파일 network-first 캐싱으로 업데이트 반영 문제 완화
- 누락 CSS 변수(`--card`, `--soft`, `--accent`) 보완
- `〜しか〜ない` 예문 10분 표기 오타 수정
- v7 → v8 localStorage 자동 마이그레이션

## v7
- 상용한자 2,136자를 N5 103 / N4 181 / N3 324 / N2 415 / N1 1,113자로 정확히 분배
- 중복 글자와 총 개수, 레벨별 개수를 런타임에서 자동 검증
- 한자 공부방에 레벨별 학습 진행도와 전체 2,136자 진행도 패널 추가
- 각 레벨 분포 카드에서 바로 해당 레벨 한자 목록으로 이동
- v6 localStorage 학습 기록 자동 마이그레이션
- JLPT 분류를 공식 목록이 아닌 학습용 참고 분류로 명확히 표시

## v6
- PWA manifest / service worker
- JSON backup & restore
- study statistics and 7-day chart
- v1/v2 localStorage migration to v6

## v5
- kanji related words can be added to a personal vocabulary deck
- vocabulary search and unlearned filter

## v4
- quiz modes: mixed / meaning / reading / listening / weak
- weak-item tracking and focused weak review
- cumulative quiz accuracy

## v3
- daily study goal and deterministic daily learning queue
- daily completion tracking
- curated core pack expanded to 125 vocabulary items and 60 grammar points

## v2
- KANJIDIC large kanji library
- kanji → vocabulary → grammar → quiz → SRS course structure
