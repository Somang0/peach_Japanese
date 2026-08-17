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
