# 🍑 Peach Japanese · 복숭아 일본어

> **짧게 배우고, 잊기 전에 다시 만나기.**  
> JLPT N5 → N1 일본어 · 한자 학습용 개인 웹앱입니다.

## v1 핵심 기능

- N5 / N4 / N3 / N2 / N1 레벨 전환
- 오늘의 학습 대시보드
- 5분 혼합 학습: 한자 + 단어 + 문법
- SRS 방식의 로컬 복습 큐
- 한자 카드: 뜻, 음독, 훈독, 예시 단어, 암기 연결
- 브라우저 Canvas를 이용한 한자 직접 쓰기
- 히라가나 / 가타카나 46자 표
- Web Speech API 기반 일본어 발음 듣기
- 단어 예문 / 문법 예문
- 레벨별 랜덤 퀴즈
- 한자·단어·문법 통합 검색 (`/` 단축키)
- 연속 학습일 / 진행률 / 세션 기록
- localStorage 저장
- 다크모드
- 모바일 하단 메뉴 + 데스크톱 사이드바
- GitHub Pages에 바로 배포 가능한 정적 사이트

## 학습 UX 설계 참고

기능을 그대로 복제하지 않고 다음 학습 패턴을 참고해 별도 UI로 구성했습니다.

- **일본어 한자 공부방**: N5→N1 탐색, 한자별 기본 정보/읽기/예시, 검색, 암기 테스트 흐름
- **Duolingo**: 짧은 세션, 진행감, 연속 학습
- **WaniKani**: 한자와 어휘 연결, mnemonic, SRS 복습
- **Bunpro**: 문법 포인트 + 예문 + 반복 복습
- **Renshuu**: 학습자 레벨에 따른 필터와 맞춤 학습

## JLPT 레벨 데이터에 대한 주의

현재 JLPT는 N5(기초)부터 N1(고급)까지 5단계이지만 시험 주관 기관은 고정된 공식 어휘/한자 목록을 제공하는 방식이 아닙니다. 따라서 이 프로젝트의 `level` 값은 **학습용 추천 분류**로 취급합니다.

v1에 포함된 학습 데이터는 **UI/학습 엔진 검증용 스타터 데이터**입니다. 전체 N5~N1 데이터셋을 추가할 때는 사용자가 직접 보유한 자료 또는 라이선스를 확인한 데이터셋을 사용합니다.

## 데이터 구조

### Kanji

```js
{
  id: "k-day",
  level: "N5",
  char: "日",
  meaning: "날, 해",
  on: "ニチ・ジツ",
  kun: "ひ・か",
  stroke: 4,
  mnemonic: "...",
  examples: [["日本", "にほん", "일본"]]
}
```

### Vocabulary

```js
{
  id: "v-n5-1",
  level: "N5",
  word: "食べる",
  reading: "たべる",
  meaning: "먹다",
  example: "朝ご飯を食べます。",
  exampleKo: "아침밥을 먹습니다."
}
```

### Grammar

```js
{
  id: "g-n5-1",
  level: "N5",
  pattern: "〜てください",
  meaning: "~해 주세요",
  note: "...",
  example: "ここに名前を書いてください。",
  exampleKo: "여기에 이름을 써 주세요."
}
```

## 파일 구조

```text
peach_Japanese/
├─ index.html
├─ style.css
├─ data.js
├─ app.js
├─ favicon.svg
└─ README.md
```

## GitHub Pages 배포

1. 이 저장소의 루트에 위 파일들을 업로드
2. Commit / Push
3. `Settings → Pages`
4. `Deploy from a branch`
5. `main` / `/(root)` 선택
6. 저장 후 Pages 주소에서 확인

## 다음 버전 후보

- 전체 N5~N1 한자/어휘 데이터 Import
- KANJIDIC2/JMdict 기반 데이터 파이프라인 + 라이선스 고지
- JLPT 독해 문제
- 듣기 퀴즈
- 한자 획순 애니메이션
- 오답노트 / 즐겨찾기
- 사용자 메모
- 아직 안 배운 항목만 학습
- SRS 복습 캘린더
- PWA 오프라인 모드
- PC/휴대폰 학습 기록 동기화

---

**桃は一日にしてならず。**  
매일 조금씩 쌓아가기 🍑
