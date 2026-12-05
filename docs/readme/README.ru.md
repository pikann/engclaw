<!-- Summary of ../../README.md. Corrections by native speakers are welcome. -->

<p align="center">
  <img src="../../apps/desktop/build/icon.svg" alt="Engclaw" width="128" height="128">
</p>

<h1 align="center">Engclaw</h1>

[English](../../README.md) · [Tiếng Việt](README.vi.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Italiano](README.it.md) · [Polski](README.pl.md) · Русский · [Українська](README.uk.md) · [Türkçe](README.tr.md) · [Bahasa Indonesia](README.id.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · [한국어](README.ko.md)

> Это краткое изложение на русском. Полная и актуальная версия — [README на английском](../../README.md).

_Курс английского был не по карману, поэтому я сделал свой. Бесплатный, с открытым кодом и никогда не вздыхает над вашим «th». Предупреждаем: оценивает строго._

[macOS (.dmg)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-macOS-arm64.dmg) · [Windows (.exe)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-Windows-x64.exe) · [Linux (AppImage)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-Linux-x64.AppImage) · [Linux (.deb)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-Linux-x64.deb) · [Другие файлы и контрольные суммы](https://github.com/pikann/engclaw/releases/latest)

![Обзор Engclaw: практика, shadowing, игра, IPA, словари, разговор, перевод и быстрый перевод.](../media/tour.gif)

[Скачать видео (MP4, 1080p, 74 секунды)](../media/tour.mp4)

Engclaw — настольное приложение с открытым исходным кодом (macOS, Windows, Linux) для тренировки английского произношения. Оно по звукам оценивает, как вы произносите фразу по сравнению с образцом, и позволяет заниматься shadowing по видео YouTube. Можно учить английский или китайский (Китай).

- **Практика**: читайте вслух или говорите свободно и смотрите, какие звуки, слова и интонацию исправить.
- **Shadowing**: повторяйте фразы из видео YouTube с расшифровкой или проверяйте себя диктантом.
- **Игра на произношение**: проходите главы слово за словом и собирайте звёзды.
- **Изучение IPA**: осваивайте звуки английского по одному, на слух и голосом.
- **Словарь**: ищите слова с IPA, корнями и семьями слов и учите их по карточкам.
- **Перевод** (необязательно): перевод с несколькими вариантами или исправление предложения через вашего ИИ-провайдера.
- **Беседа** (по желанию): разговаривайте с ИИ-агентом через настроенного вами провайдера.

<table>
  <tr>
    <td align="center" colspan="2"><img src="../media/practice.gif" alt="Практика" width="760"><br><sub><b>Практика</b></sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="../media/ipa.gif" alt="Изучение IPA" width="420"><br><sub><b>Изучение IPA</b></sub></td>
    <td align="center" width="50%"><img src="../media/coaching.gif" alt="Подсказки в беседе" width="420"><br><sub><b>Подсказки в беседе</b></sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="../media/translate.gif" alt="Перевод" width="420"><br><sub><b>Перевод</b></sub></td>
    <td align="center" width="50%"><img src="../media/dictionaries.gif" alt="Загружаемые словари" width="420"><br><sub><b>Загружаемые словари</b></sub></td>
  </tr>
  <tr>
    <td align="center" colspan="2"><img src="../media/quick-translate.gif" alt="Быстрый перевод" width="760"><br><sub><b>Быстрый перевод</b></sub></td>
  </tr>
</table>

## Как работает оценка

Всё выполняется на вашем компьютере: модель распознаёт звуки записи, espeak-ng строит ожидаемые, их сравнивают и отмечают каждое расхождение. Оценка из 100 — это подсказка, а не экзамен.

## Конфиденциальность

- Без сервера, учётной записи и телеметрии.
- Записи, история и настройки хранятся на вашем компьютере.
- Сеть используется только по необходимости: модели с Hugging Face, выбранное видео YouTube, проверка обновлений на GitHub (отключается), картинки Wikimedia (отключаются) и ваш ИИ-провайдер, если настроен.

## Требования

|                     |                                                  |
| ------------------- | ------------------------------------------------ |
| **macOS**           | Только Apple Silicon (arm64)                     |
| **Windows / Linux** | x64                                              |
| **Место на диске**  | Около 1,5 ГБ для речевых моделей плюс приложение |
| **Память**          | Рекомендуется от 8 ГБ ОЗУ                        |

## Установка

Скачайте файл для своей системы по ссылкам выше. При первой оценке Engclaw покажет названия, размеры и лицензии моделей и спросит перед загрузкой.

## YouTube

Получение субтитров и аудио вне официального плеера может нарушать Условия использования YouTube. Функция предназначена только для личных учебных целей, ответственность за использование несёте вы. Engclaw не связан с YouTube или Google.

## Документация

- [Руководство пользователя](../user-guide.md) (English)
- [Участие в проекте](../../CONTRIBUTING.md) (English)

## Лицензия

[`GPL-3.0-or-later`](../../LICENSE): GNU GPL v3.0 или новее. [MODEL_LICENSES.md](../../MODEL_LICENSES.md) · [THIRD_PARTY_LICENSES.md](../../THIRD_PARTY_LICENSES.md)
