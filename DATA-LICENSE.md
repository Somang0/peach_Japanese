# Data sources and licences

## KANJIDIC / KANJIDIC2

Japanese kanji dictionary information used by this project is based on data from the **Electronic Dictionary Research and Development Group (EDRDG)** KANJIDIC/KANJIDIC2 project.

- Project: https://www.edrdg.org/wiki/index.php/KANJIDIC_Project
- Licence statement: https://www.edrdg.org/edrdg/licence.html
- Licence: **Creative Commons Attribution-ShareAlike 4.0 International (CC BY-SA 4.0)**

KANJIDIC2 contains Japanese readings, meanings, stroke counts, school grade information, frequency information and other kanji metadata.

Copyright in the EDRDG dictionary files remains with EDRDG / the relevant copyright holders. This project does not claim ownership of that dictionary material.

## JSON conversion / JLPT reference classification

The browser currently loads JSON prepared by the public `davidluzgouveia/kanji-data` repository:

- https://github.com/davidluzgouveia/kanji-data

The application only reads the fields needed for the study UI, such as character, strokes, grade, frequency, JLPT reference level, meanings and Japanese readings.

The N5~N1 classification is **not an official JLPT fixed kanji list**. The official JLPT FAQ explains that after the 2010 revision it does not publish a fixed Test Content Specification containing vocabulary, kanji and grammar lists.

- JLPT FAQ: https://www.jlpt.jp/e/faq/

## App-authored content

Korean explanations, Korean meanings, mnemonics, UI text and starter examples authored specifically for Peach Japanese are separate from the EDRDG dictionary material.

## JMdict related-word lookup

When the user presses **관련 단어**, the app queries `kanjiapi.dev` for words containing that kanji. kanjiapi.dev documents that its word endpoints are built from JMdict/EDICT data. The related-word panel identifies this source in the UI.

- API: https://kanjiapi.dev/
- Source project: https://github.com/onlyskin/kanjiapi.dev
- JMdict/EDICT licence: https://www.edrdg.org/edrdg/licence.html

## Core learning pack

The Korean meanings, short explanations and example sentences in the built-in N5~N1 core vocabulary/grammar pack are app-authored study content. The level labels are study-oriented reference labels and are not presented as an official JLPT item list.

Related words added by a learner from the kanji detail screen retain the JMdict/kanjiapi source context and may display an English gloss when no Korean gloss is available.


## JLPT 학습용 분포 (v7+)

- 레벨별 목표 개수: N5 103 / N4 181 / N3 324 / N2 415 / N1 1,113 = 총 2,136자
- 위 **개수 분포**는 일본어 한자 공부방(nihongokanji.com)의 공개 안내를 UX 참고값으로 확인했습니다.
- 해당 사이트의 한자 배열, 해설, 페이지 문구, 번호 체계는 복제하지 않습니다.
- 실제 한자 메타데이터는 KANJIDIC 계열 공개 데이터셋을 사용합니다.
- JLPT 공식 기관은 고정 한자 목록을 공개하지 않으므로, 본 사이트의 N5~N1 배정은 학습용 참고 분류입니다.
