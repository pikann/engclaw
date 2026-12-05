<!-- Summary of ../../README.md. Corrections by native speakers are welcome. -->

<p align="center">
  <img src="../../apps/desktop/build/icon.svg" alt="Engclaw" width="128" height="128">
</p>

<h1 align="center">Engclaw</h1>

[English](../../README.md) · [Tiếng Việt](README.vi.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Italiano](README.it.md) · [Polski](README.pl.md) · [Русский](README.ru.md) · [Українська](README.uk.md) · [Türkçe](README.tr.md) · [Bahasa Indonesia](README.id.md) · [简体中文](README.zh-CN.md) · 繁體中文 · [日本語](README.ja.md) · [한국어](README.ko.md)

> 這是中文簡介。完整且最新的版本請見[英文版 README](../../README.md)。

_上不起英文課，於是我自己做了一個。免費、開源，而且從不對你的「th」嘆氣。提醒：它評分很嚴。_

[macOS (.dmg)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-macOS-arm64.dmg) · [Windows (.exe)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-Windows-x64.exe) · [Linux (AppImage)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-Linux-x64.AppImage) · [Linux (.deb)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-Linux-x64.deb) · [其他檔案與校驗碼](https://github.com/pikann/engclaw/releases/latest)

![Engclaw 功能總覽：練習、跟讀、遊戲、IPA 學習、字典、對話、翻譯和快速翻譯。](../media/tour.gif)

[下載影片（MP4，1080p，74 秒）](../media/tour.mp4)

Engclaw 是一款開源桌面應用程式（macOS、Windows、Linux），用來練習英語發音。它逐音素比較你念句子與參考音的差異並評分，還能用 YouTube 影片做跟讀練習。學習語言可選英語或中文（中國大陸）。

- **練習**：朗讀句子或自由表達，查看需要修正的音、詞和語調。
- **跟讀**：跟讀附字幕的 YouTube 影片句子，或用聽寫自我測驗。
- **發音遊戲**：逐字闖關，收集星星。
- **學習 IPA**：用耳朵和嗓音逐一掌握英語音素。
- **字典**：查詢附音標、字根和字族的單字，並用閃卡複習。
- **翻譯**（選用）：透過你的 AI 服務商翻譯並提供多個選項，或修改句子。
- **對話**（選用）：透過你自行設定的服務商與 AI 口說夥伴交談。

<table>
  <tr>
    <td align="center" colspan="2"><img src="../media/practice.gif" alt="練習" width="760"><br><sub><b>練習</b></sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="../media/ipa.gif" alt="學習 IPA" width="420"><br><sub><b>學習 IPA</b></sub></td>
    <td align="center" width="50%"><img src="../media/coaching.gif" alt="對話中的發音回饋" width="420"><br><sub><b>對話中的發音回饋</b></sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="../media/translate.gif" alt="翻譯" width="420"><br><sub><b>翻譯</b></sub></td>
    <td align="center" width="50%"><img src="../media/dictionaries.gif" alt="可下載的字典" width="420"><br><sub><b>可下載的字典</b></sub></td>
  </tr>
  <tr>
    <td align="center" colspan="2"><img src="../media/quick-translate.gif" alt="快速翻譯" width="760"><br><sub><b>快速翻譯</b></sub></td>
  </tr>
</table>

## 評分原理

一切都在你的電腦上執行：模型辨識錄音中的音素，espeak-ng 產生應有的音素，兩者比對並標出每處差異。百分制分數只是輔助，並非考試。

## 隱私權

- 沒有伺服器、帳號或遙測。
- 錄音、紀錄和設定都儲存在本機。
- 僅在需要時連網：從 Hugging Face 下載模型、取得你選擇的 YouTube 影片、在 GitHub 檢查更新（可關閉）、從 Wikimedia 取得插圖（可關閉），以及你設定的 AI 服務商。

## 系統需求

|                     |                                     |
| ------------------- | ----------------------------------- |
| **macOS**           | 僅支援 Apple Silicon（arm64）       |
| **Windows / Linux** | x64                                 |
| **磁碟空間**        | 語音模型約 1.5 GB，另加應用程式本身 |
| **記憶體**          | 建議 8 GB 以上                      |

## 安裝

透過上方連結下載適合你系統的檔案。首次使用評分功能時，Engclaw 會顯示模型名稱、大小和授權條款，並在下載前詢問你。

## YouTube

在官方播放器之外取得字幕和音訊可能違反 YouTube 服務條款。此功能僅供個人學習使用，使用方式由你自行負責。Engclaw 與 YouTube 和 Google 沒有任何關聯。

## 文件

- [使用指南](../user-guide.md) (English)
- [參與貢獻](../../CONTRIBUTING.md) (English)

## 授權條款

[`GPL-3.0-or-later`](../../LICENSE): GNU GPL v3.0 或更新版本。 [MODEL_LICENSES.md](../../MODEL_LICENSES.md) · [THIRD_PARTY_LICENSES.md](../../THIRD_PARTY_LICENSES.md)
