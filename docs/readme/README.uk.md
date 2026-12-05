<!-- Summary of ../../README.md. Corrections by native speakers are welcome. -->

<p align="center">
  <img src="../../apps/desktop/build/icon.svg" alt="Engclaw" width="128" height="128">
</p>

<h1 align="center">Engclaw</h1>

[English](../../README.md) · [Tiếng Việt](README.vi.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Italiano](README.it.md) · [Polski](README.pl.md) · [Русский](README.ru.md) · Українська · [Türkçe](README.tr.md) · [Bahasa Indonesia](README.id.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · [한국어](README.ko.md)

> Це короткий виклад українською. Повна та актуальна версія — [README англійською](../../README.md).

_Курс англійської був не по кишені, тож я зробив власний. Безкоштовний, з відкритим кодом і ніколи не зітхає над вашим «th». Попередження: оцінює суворо._

[macOS (.dmg)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-macOS-arm64.dmg) · [Windows (.exe)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-Windows-x64.exe) · [Linux (AppImage)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-Linux-x64.AppImage) · [Linux (.deb)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-Linux-x64.deb) · [Інші файли та контрольні суми](https://github.com/pikann/engclaw/releases/latest)

![Огляд Engclaw: практика, shadowing, гра, IPA, словники, розмова, переклад і швидкий переклад.](../media/tour.gif)

[Завантажити відео (MP4, 1080p, 74 секунди)](../media/tour.mp4)

Engclaw — настільний застосунок з відкритим кодом (macOS, Windows, Linux) для тренування англійської вимови. Він за звуками оцінює, як ви вимовляєте речення порівняно зі зразком, і дає змогу займатися shadowing з відео YouTube. Можна вчити англійську або китайську (Китай).

- **Практика**: читайте вголос або говоріть вільно й дивіться, які звуки, слова та інтонацію виправити.
- **Shadowing**: повторюйте речення з відео YouTube з розшифровкою або перевіряйте себе диктантом.
- **Гра на вимову**: проходьте розділи слово за словом і збирайте зірки.
- **Вивчення IPA**: опановуйте звуки англійської по одному, на слух і голосом.
- **Словник**: шукайте слова з IPA, коренями та родинами слів і вчіть їх за картками.
- **Переклад** (необов’язково): переклад із кількома варіантами або виправлення речення через вашого ШІ-провайдера.
- **Розмова** (за бажанням): спілкуйтеся з ШІ-агентом через налаштованого вами провайдера.

<table>
  <tr>
    <td align="center" colspan="2"><img src="../media/practice.gif" alt="Практика" width="760"><br><sub><b>Практика</b></sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="../media/ipa.gif" alt="Вивчення IPA" width="420"><br><sub><b>Вивчення IPA</b></sub></td>
    <td align="center" width="50%"><img src="../media/coaching.gif" alt="Підказки в розмові" width="420"><br><sub><b>Підказки в розмові</b></sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="../media/translate.gif" alt="Переклад" width="420"><br><sub><b>Переклад</b></sub></td>
    <td align="center" width="50%"><img src="../media/dictionaries.gif" alt="Словники для завантаження" width="420"><br><sub><b>Словники для завантаження</b></sub></td>
  </tr>
  <tr>
    <td align="center" colspan="2"><img src="../media/quick-translate.gif" alt="Швидкий переклад" width="760"><br><sub><b>Швидкий переклад</b></sub></td>
  </tr>
</table>

## Як працює оцінювання

Усе виконується на вашому комп’ютері: модель розпізнає звуки запису, espeak-ng будує очікувані, їх порівнюють і позначають кожну розбіжність. Оцінка зі 100 — це підказка, а не іспит.

## Приватність

- Без сервера, облікового запису та телеметрії.
- Записи, історія й налаштування зберігаються на вашому комп’ютері.
- Мережа використовується лише за потреби: моделі з Hugging Face, обране відео YouTube, перевірка оновлень на GitHub (вимикається), зображення Wikimedia (вимикаються) та ваш ШІ-провайдер, якщо налаштований.

## Вимоги

|                     |                                                        |
| ------------------- | ------------------------------------------------------ |
| **macOS**           | Лише Apple Silicon (arm64)                             |
| **Windows / Linux** | x64                                                    |
| **Місце на диску**  | Близько 1,5 ГБ для мовленнєвих моделей плюс застосунок |
| **Пам’ять**         | Рекомендовано щонайменше 8 ГБ ОЗП                      |

## Встановлення

Завантажте файл для своєї системи за посиланнями вгорі. Під час першого оцінювання Engclaw покаже назви, розміри та ліцензії моделей і запитає перед завантаженням.

## YouTube

Отримання субтитрів і аудіо поза офіційним плеєром може порушувати Умови використання YouTube. Функція призначена лише для особистих навчальних цілей, відповідальність за використання несете ви. Engclaw не пов’язаний із YouTube чи Google.

## Документація

- [Посібник користувача](../user-guide.md) (English)
- [Участь у проєкті](../../CONTRIBUTING.md) (English)

## Ліцензія

[`GPL-3.0-or-later`](../../LICENSE): GNU GPL v3.0 або новіша. [MODEL_LICENSES.md](../../MODEL_LICENSES.md) · [THIRD_PARTY_LICENSES.md](../../THIRD_PARTY_LICENSES.md)
