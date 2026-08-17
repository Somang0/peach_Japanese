# 🍑 복숭아 일본어 · Peach Japanese v2

JLPT N5 → N1 일본어 학습을 **한자 → 단어 → 문법 → 퀴즈 → SRS 복습** 흐름으로 이어주는 정적 웹앱입니다.

GitHub Pages에서 바로 배포할 수 있도록 HTML/CSS/Vanilla JavaScript만 사용합니다.

## v2 핵심 변화

- **학습 코스**: 한자 → 단어 → 문법 → 퀴즈 → SRS 순서로 공부
- **JLPT N5~N1 레벨 전환**
- **상용한자 전체 보기**
- **KANJIDIC 전체 13,000+ 한자 사전**을 필요할 때만 로드
- 한자 검색: 글자 / 음독 / 훈독 / 뜻
- 정렬: 사용 빈도 / 획수 / 일본 학교 학년 / 문자순
- 대량 한자용 페이지네이션
- 한자 상세: 읽기, 뜻, 획수, 빈도, 예시, 개인 암기 메모, 즐겨찾기
- 모든 한자에서 **관련 단어**를 눌러 JMdict 기반 실제 단어를 불러오기
- 직접 써보기 Canvas
- 일본어 TTS 발음 듣기
- 5분 통합 학습
- SRS 복습
- 퀴즈
- 히라가나 / 가타카나
- 다크모드
- PC 사이드바 + 모바일 하단 메뉴
- localStorage 학습 기록
- IndexedDB 한자 데이터 캐시

## 한자 데이터

대량 한자 데이터는 브라우저에서 공개 데이터셋을 읽어옵니다.

- EDRDG KANJIDIC/KANJIDIC2 기반 한자 정보
- 기본 보기: 상용한자 데이터
- `전체 사전 13k+`: 전체 KANJIDIC 계열 데이터 지연 로딩
- 대용량 데이터를 `data.js`에 박아 넣지 않아 첫 로딩과 GitHub 저장소 크기를 줄임
- 처음 읽은 데이터는 IndexedDB에 캐시되어 이후 로딩을 줄임

**중요:** 2010년 이후 JLPT는 공식 고정 어휘/한자 목록을 공개하지 않습니다. 사이트의 N5~N1 분류는 학습용 참고 분류입니다.

## 데이터 언어

KANJIDIC 원 데이터의 기본 뜻은 영어입니다. v1부터 직접 큐레이션한 기본 한자는 한국어 뜻·예시·암기 힌트를 우선 표시하고, 나머지 한자는 원 데이터의 영문 뜻임을 UI에서 구분합니다.

## 파일

```text
index.html
style.css
data.js
app.js
favicon.svg
README.md
DATA-LICENSE.md
```

## GitHub Pages 배포

1. 이 폴더의 파일을 `peach_Japanese` 저장소 루트에 올립니다.
2. Commit / Push 합니다.
3. GitHub `Settings → Pages`
4. `Deploy from a branch`
5. `main` / `/(root)` 선택

추천 커밋 메시지:

```text
Update Peach Japanese v2 - full kanji library and study course
```

## 브라우저 저장 데이터

- 학습 완료
- SRS 복습 예정
- 연속 학습일
- 세션 기록
- 한자 즐겨찾기
- 개인 암기 메모
- 테마

학습 기록은 `localStorage`, 대용량 한자 캐시는 `IndexedDB`를 사용합니다.

## 다음 확장 후보

- JMdict 기반 N5~N1 단어 대량 확장
- 문법 데이터 대량 확장
- 한자별 실제 단어 자동 연결
- 오답 전용 복습
- 쓰기 획순 애니메이션
- 듣기 퀴즈
- 한국어 한자 뜻 데이터 보강
- PWA / 오프라인 설치
- 계정 동기화

## 데이터 출처 / 라이선스

`DATA-LICENSE.md`를 확인하세요.
