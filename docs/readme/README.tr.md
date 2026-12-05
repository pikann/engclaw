<!-- Summary of ../../README.md. Corrections by native speakers are welcome. -->

<p align="center">
  <img src="../../apps/desktop/build/icon.svg" alt="Engclaw" width="128" height="128">
</p>

<h1 align="center">Engclaw</h1>

[English](../../README.md) · [Tiếng Việt](README.vi.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Italiano](README.it.md) · [Polski](README.pl.md) · [Русский](README.ru.md) · [Українська](README.uk.md) · Türkçe · [Bahasa Indonesia](README.id.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · [한국어](README.ko.md)

> Bu, Türkçe bir özettir. Tam ve güncel sürüm [İngilizce README](../../README.md) dosyasıdır.

_İngilizce kursuna param yetmedi, ben de bir tane yaptım. Ücretsiz, açık kaynak ve “th” sesinize asla iç çekmez. Uyarı: notu serttir._

[macOS (.dmg)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-macOS-arm64.dmg) · [Windows (.exe)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-Windows-x64.exe) · [Linux (AppImage)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-Linux-x64.AppImage) · [Linux (.deb)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-Linux-x64.deb) · [Diğer dosyalar ve sağlama toplamları](https://github.com/pikann/engclaw/releases/latest)

![Engclaw turu: alıştırma, shadowing, oyun, IPA, sözlükler, sohbet, çeviri ve hızlı çeviri.](../media/tour.gif)

[Videoyu indir (MP4, 1080p, 74 saniye)](../media/tour.mp4)

Engclaw, İngilizce telaffuz çalışmak için açık kaynaklı bir masaüstü uygulamasıdır (macOS, Windows, Linux). Bir cümleyi referansa göre nasıl söylediğinizi ses ses puanlar ve YouTube videolarıyla shadowing yapmanızı sağlar. İngilizce veya Çince (Çin) öğrenebilirsiniz.

- **Alıştırma**: sesli okuyun ya da serbestçe konuşun; hangi ses, sözcük ve tonlamayı düzelteceğinizi görün.
- **Shadowing**: dökümü olan bir YouTube videosundaki cümleleri tekrarlayın ya da dikte ile kendinizi sınayın.
- **Telaffuz oyunu**: bölümleri sözcük sözcük geçin ve yıldız toplayın.
- **IPA öğrenin**: İngilizce sesleri tek tek, kulakla ve sesle öğrenin.
- **Sözlük**: IPA, kök ve sözcük aileleriyle arama yapın, bilgi kartlarıyla çalışın.
- **Çeviri** (isteğe bağlı): yapay zekâ sağlayıcınızla birkaç seçenekli çeviri yapın veya bir cümleyi düzelttirin.
- **Sohbet** (isteğe bağlı): kendi ayarladığınız sağlayıcıyla bir yapay zekâ temsilcisiyle konuşun.

<table>
  <tr>
    <td align="center" colspan="2"><img src="../media/practice.gif" alt="Alıştırma" width="760"><br><sub><b>Alıştırma</b></sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="../media/ipa.gif" alt="IPA öğrenin" width="420"><br><sub><b>IPA öğrenin</b></sub></td>
    <td align="center" width="50%"><img src="../media/coaching.gif" alt="Sohbette geri bildirim" width="420"><br><sub><b>Sohbette geri bildirim</b></sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="../media/translate.gif" alt="Çeviri" width="420"><br><sub><b>Çeviri</b></sub></td>
    <td align="center" width="50%"><img src="../media/dictionaries.gif" alt="İndirilebilir sözlükler" width="420"><br><sub><b>İndirilebilir sözlükler</b></sub></td>
  </tr>
  <tr>
    <td align="center" colspan="2"><img src="../media/quick-translate.gif" alt="Hızlı çeviri" width="760"><br><sub><b>Hızlı çeviri</b></sub></td>
  </tr>
</table>

## Puanlama nasıl çalışır

Her şey bilgisayarınızda çalışır: bir model kaydınızdaki sesleri tanır, espeak-ng beklenen sesleri üretir, ikisi karşılaştırılır ve her fark işaretlenir. 100 üzerinden puan bir yardımcıdır, sınav değildir.

## Gizlilik

- Sunucu, hesap ve telemetri yoktur.
- Kayıtlarınız, geçmişiniz ve ayarlarınız bilgisayarınızda kalır.
- Ağ yalnızca gerektiğinde kullanılır: Hugging Face’ten modeller, seçtiğiniz YouTube videosu, GitHub’da güncelleme denetimi (kapatılabilir), Wikimedia görselleri (kapatılabilir) ve ayarlarsanız yapay zekâ sağlayıcınız.

## Gereksinimler

|                     |                                                         |
| ------------------- | ------------------------------------------------------- |
| **macOS**           | Yalnızca Apple Silicon (arm64)                          |
| **Windows / Linux** | x64                                                     |
| **Disk alanı**      | Konuşma modelleri için yaklaşık 1,5 GB, ayrıca uygulama |
| **Bellek**          | En az 8 GB RAM önerilir                                 |

## Kurulum

Yukarıdaki bağlantılardan sisteminize uygun dosyayı indirin. İlk puanlamada Engclaw modellerin adını, boyutunu ve lisansını gösterir ve indirmeden önce sorar.

## YouTube

Altyazı ve sesi resmî oynatıcı dışında almak YouTube Hizmet Şartları’na aykırı olabilir. Bu özellik yalnızca kişisel ve eğitsel kullanım içindir; kullanım sorumluluğu size aittir. Engclaw’ın YouTube veya Google ile bağlantısı yoktur.

## Belgeler

- [Kullanıcı kılavuzu](../user-guide.md) (English)
- [Katkıda bulunma](../../CONTRIBUTING.md) (English)

## Lisans

[`GPL-3.0-or-later`](../../LICENSE): GNU GPL v3.0 veya sonrası. [MODEL_LICENSES.md](../../MODEL_LICENSES.md) · [THIRD_PARTY_LICENSES.md](../../THIRD_PARTY_LICENSES.md)
