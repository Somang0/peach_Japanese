# 🍑 Peach Japanese v9-debug Debug Report

검사일: 2026-08-17

## 통합 한자 JSON
- 원본 항목: 2,141
- 빈 한자 항목: 4
- 중복 한자: `真` 1건
- 정규화 후 고유 한자: **2,136**
- `no`: 1~2,136 연속, 누락/중복 0
- N5 103 / N4 181 / N3 324 / N2 415 / N1 1,113

앱에는 긴 모양 해설/상세 설명 원문 대신 글자·학습 순서·기본 한국어 뜻·음독/훈독을 정규화한 `kanji-integrated.json`을 포함했습니다.

## 주요 수정
- `data.js`의 `jouyou`와 `app.js`의 `joyo` 키 불일치 수정
- 상용한자 2,136자를 로컬 JSON에서 로드
- v9 전용 IndexedDB 캐시 키 `joyo-v9-integrated`
- v8 → v9 localStorage 자동 마이그레이션
- PWA cache name `peach-japanese-v9-debug-appshell`
- 서비스워커 앱 셸에 `kanji-integrated.json` 추가
- 상단/모바일 다크모드 빠른 토글 및 다크 UI 대비 보강
- Canvas 크기/pointer capture 보강

## 검사 결과
- `app.js`, `data.js`, `sw.js`: `node --check` 통과
- `manifest.webmanifest`, `kanji-integrated.json`: JSON 파싱 통과
- 상용한자 2,136자와 레벨별 목표 개수 검증 통과
- 이전 Headless Chromium DOM 검사에서 화면 오류 0
- `✓ 2,136자 검증 완료`, `鬱` 검색/상세, 다크모드, 모바일 UI 확인
- 손상된 v9 localStorage 복구 및 v8 → v9 마이그레이션 확인

## 배포 후 추가 확인
이 환경에서는 GitHub Pages에 실제 설치된 Service Worker의 업데이트 사이클 전체를 재현하지 않았습니다.
배포 후 DevTools → Application에서 `peach-japanese-v9-debug-appshell`과 `kanji-integrated.json` 캐시를 확인하세요.
전체 13k+ KANJIDIC와 kanjiapi.dev 관련 단어는 실제 네트워크 환경에서 한 번 더 확인하는 것을 권장합니다.
