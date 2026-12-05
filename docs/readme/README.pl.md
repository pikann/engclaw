<!-- Summary of ../../README.md. Corrections by native speakers are welcome. -->

<p align="center">
  <img src="../../apps/desktop/build/icon.svg" alt="Engclaw" width="128" height="128">
</p>

<h1 align="center">Engclaw</h1>

[English](../../README.md) · [Tiếng Việt](README.vi.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Italiano](README.it.md) · Polski · [Русский](README.ru.md) · [Українська](README.uk.md) · [Türkçe](README.tr.md) · [Bahasa Indonesia](README.id.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · [한국어](README.ko.md)

> To streszczenie po polsku. Pełna i aktualna wersja to [README po angielsku](../../README.md).

_Nie stać mnie było na kurs angielskiego, więc zbudowałem własny. Darmowy, otwartoźródłowy i nigdy nie wzdycha nad twoim „th”. Uwaga: ocenia surowo._

[macOS (.dmg)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-macOS-arm64.dmg) · [Windows (.exe)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-Windows-x64.exe) · [Linux (AppImage)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-Linux-x64.AppImage) · [Linux (.deb)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-Linux-x64.deb) · [Inne pliki i sumy kontrolne](https://github.com/pikann/engclaw/releases/latest)

![Przegląd Engclaw: ćwiczenia, shadowing, gra, IPA, słowniki, rozmowa, tłumaczenie i szybkie tłumaczenie.](../media/tour.gif)

[Pobierz film (MP4, 1080p, 74 sekundy)](../media/tour.mp4)

Engclaw to otwartoźródłowa aplikacja na komputer (macOS, Windows, Linux) do ćwiczenia wymowy angielskiej. Ocenia głoska po głosce, jak mówisz zdanie w porównaniu ze wzorcem, i pozwala na shadowing z filmami z YouTube. Możesz uczyć się angielskiego lub chińskiego (Chiny).

- **Ćwiczenie**: czytaj na głos lub mów swobodnie i sprawdź, które głoski, słowa i intonację poprawić.
- **Shadowing**: powtarzaj zdania z filmu na YouTube z transkrypcją lub sprawdź się w dyktandzie.
- **Gra wymowy**: zaliczaj rozdziały słowo po słowie i zbieraj gwiazdki.
- **Nauka IPA**: poznawaj angielskie dźwięki po kolei, słuchem i głosem.
- **Słownik**: wyszukuj słowa z IPA, rdzeniami i rodzinami wyrazów i ucz się z fiszek.
- **Tłumaczenie** (opcjonalnie): tłumacz z kilkoma propozycjami lub popraw zdanie przez własnego dostawcę AI.
- **Rozmowa** (opcjonalnie): rozmawiaj z agentem AI przez skonfigurowanego przez siebie dostawcę.

<table>
  <tr>
    <td align="center" colspan="2"><img src="../media/practice.gif" alt="Ćwiczenie" width="760"><br><sub><b>Ćwiczenie</b></sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="../media/ipa.gif" alt="Nauka IPA" width="420"><br><sub><b>Nauka IPA</b></sub></td>
    <td align="center" width="50%"><img src="../media/coaching.gif" alt="Wskazówki w rozmowie" width="420"><br><sub><b>Wskazówki w rozmowie</b></sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="../media/translate.gif" alt="Tłumaczenie" width="420"><br><sub><b>Tłumaczenie</b></sub></td>
    <td align="center" width="50%"><img src="../media/dictionaries.gif" alt="Słowniki do pobrania" width="420"><br><sub><b>Słowniki do pobrania</b></sub></td>
  </tr>
  <tr>
    <td align="center" colspan="2"><img src="../media/quick-translate.gif" alt="Szybkie tłumaczenie" width="760"><br><sub><b>Szybkie tłumaczenie</b></sub></td>
  </tr>
</table>

## Jak działa ocena

Wszystko działa na twoim komputerze: model rozpoznaje głoski z nagrania, espeak-ng tworzy oczekiwane, obie sekwencje są porównywane, a każda różnica oznaczana. Wynik w skali do 100 to pomoc, nie egzamin.

## Prywatność

- Bez serwera, bez konta, bez telemetrii.
- Nagrania, historia i ustawienia zostają na twoim komputerze.
- Sieć jest używana tylko w razie potrzeby: modele z Hugging Face, wybrany film z YouTube, sprawdzanie aktualizacji na GitHub (można wyłączyć), ilustracje z Wikimedia (można wyłączyć) i twój dostawca AI, jeśli go ustawisz.

## Wymagania

|                      |                                            |
| -------------------- | ------------------------------------------ |
| **macOS**            | Tylko Apple Silicon (arm64)                |
| **Windows / Linux**  | x64                                        |
| **Miejsce na dysku** | Około 1,5 GB na modele mowy plus aplikacja |
| **Pamięć**           | Zalecane co najmniej 8 GB RAM              |

## Instalacja

Pobierz plik dla swojego systemu z linków powyżej. Przy pierwszej ocenie Engclaw pokazuje nazwę, rozmiar i licencję modeli i pyta przed pobraniem.

## YouTube

Pobieranie napisów i dźwięku poza oficjalnym odtwarzaczem może naruszać Warunki korzystania z YouTube. Funkcja służy wyłącznie do użytku osobistego i edukacyjnego, a za sposób użycia odpowiadasz ty. Engclaw nie jest powiązany z YouTube ani Google.

## Dokumentacja

- [Podręcznik użytkownika](../user-guide.md) (English)
- [Współtworzenie](../../CONTRIBUTING.md) (English)

## Licencja

[`GPL-3.0-or-later`](../../LICENSE): GNU GPL v3.0 lub nowsza. [MODEL_LICENSES.md](../../MODEL_LICENSES.md) · [THIRD_PARTY_LICENSES.md](../../THIRD_PARTY_LICENSES.md)
