<!-- Summary of ../../README.md. Corrections by native speakers are welcome. -->

<p align="center">
  <img src="../../apps/desktop/build/icon.svg" alt="Engclaw" width="128" height="128">
</p>

<h1 align="center">Engclaw</h1>

<div align="center">

_英会話講座に通うお金がなかったので、自分で作りました。無料でオープンソース、あなたの「th」にため息をつくこともありません。ただし採点は厳しめです。_

</div>

<p align="center">
  <a href="https://github.com/pikann/engclaw/releases/latest"><img src="https://img.shields.io/github/v/release/pikann/engclaw?label=release&color=007A7B" alt="Latest release"></a>
  <a href="https://github.com/pikann/engclaw/actions/workflows/ci.yml"><img src="https://github.com/pikann/engclaw/actions/workflows/ci.yml/badge.svg?branch=master" alt="CI status"></a>
  <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-GPL--3.0--or--later-007A7B" alt="License: GPL-3.0-or-later"></a>
  <img src="https://img.shields.io/badge/platforms-macOS%20%7C%20Windows%20%7C%20Linux-007A7B" alt="Platforms: macOS, Windows, Linux">
</p>

<p align="center">
  <a href="https://github.com/pikann/engclaw/releases/latest/download/Engclaw-macOS-arm64.dmg"><img src="https://img.shields.io/badge/Download%20for-macOS-007A7B?style=for-the-badge&logo=apple&logoColor=white" alt="Download Engclaw for macOS (Apple Silicon)"></a>
  <a href="https://github.com/pikann/engclaw/releases/latest/download/Engclaw-Windows-x64.exe"><img src="https://img.shields.io/badge/Download%20for-Windows-007A7B?style=for-the-badge&logo=data:image/svg%2Bxml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0id2hpdGUiPjxwYXRoIGQ9Ik0yIDMuNiAxMC40IDIuNXY4LjFIMnpNMTEuNCAyLjQgMjIgMXY5LjZIMTEuNHpNMiAxMS42aDguNHY4LjFMMiAxOC41ek0xMS40IDExLjZIMjJWMjNsLTEwLjYtMS40eiIvPjwvc3ZnPg%3D%3D" alt="Download Engclaw for Windows (x64)"></a>
  <a href="https://github.com/pikann/engclaw/releases/latest/download/Engclaw-Linux-x64.AppImage"><img src="https://img.shields.io/badge/Download%20for-Linux-007A7B?style=for-the-badge&logo=linux&logoColor=white" alt="Download Engclaw for Linux (x64 AppImage)"></a>
</p>

[English](../../README.md) · [Tiếng Việt](README.vi.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Italiano](README.it.md) · [Polski](README.pl.md) · [Русский](README.ru.md) · [Українська](README.uk.md) · [Türkçe](README.tr.md) · [Bahasa Indonesia](README.id.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · 日本語 · [한국어](README.ko.md)

![Engclaw の全機能紹介：練習、シャドーイング、ディクテーション、ゲーム、IPA 学習、辞書、単語カード、文法フィードバック付きの会話、翻訳、文の分析、クイック翻訳。](../media/tour.gif)

> これは日本語の要約です。完全で最新の内容は[英語版 README](../../README.md)をご覧ください。

Engclaw は英語の発音を練習するオープンソースのデスクトップアプリ（macOS、Windows、Linux）です。お手本と比べて文の言い方を音素ごとに採点し、YouTube 動画でシャドーイングもできます。学習言語は英語か中国語（中国）を選べます。

## 機能

- **練習**：音読や自由発話をして、直すべき音・単語・イントネーションを確認します。
- **シャドーイング**：字幕付き YouTube 動画の文を繰り返すか、ディクテーションで力試しします。
- **発音ゲーム**：単語ごとに章をクリアして星を集めます。
- **IPA 学習**：英語の音を耳と声で一つずつ身につけます。
- **辞書**：IPA・語根・語族付きで単語を引けます。AI に例文を書いてもらうこともできます（任意）。
- **単語カード**：単語・フレーズ・イディオムをセットにまとめ、復習のタイミングに合わせて見直し、カードごとにゲームや発音練習ができます。セットは CSV ファイルで共有できます。AI プロバイダーを使えば、説明文からセットを丸ごと作れます。
- **翻訳**（任意）：お使いの AI プロバイダーで、複数の候補付きの翻訳、文の添削、文や段落の分析（文法・イディオム・句動詞・難しい単語）ができます。
- **ライティング**（任意）：英語の文章に IELTS 形式のフィードバックをもらえます。推定バンド、文中に示される訂正、改善版を、お使いの AI プロバイダーで。
- **会話**（任意）：自分で設定したプロバイダー経由で AI と話します。発言ごとに文法のフィードバックと、より自然な言い方が表示されます。

<details>
<summary><strong>各機能の動作を見る</strong></summary>
<br>

<table>
  <tr>
    <td align="center" width="50%"><img src="../media/practice.gif" alt="練習" width="420"><br><sub><b>練習</b></sub></td>
    <td align="center" width="50%"><img src="../media/ipa.gif" alt="IPA 学習" width="420"><br><sub><b>IPA 学習</b></sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="../media/coaching.gif" alt="会話中の発音フィードバック" width="420"><br><sub><b>会話中の発音フィードバック</b></sub></td>
    <td align="center" width="50%"><img src="../media/translate.gif" alt="翻訳" width="420"><br><sub><b>翻訳</b></sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="../media/dictionary.gif" alt="辞書" width="420"><br><sub><b>辞書</b></sub></td>
    <td align="center" width="50%"><img src="../media/dictionaries.gif" alt="ダウンロードできる辞書" width="420"><br><sub><b>ダウンロードできる辞書</b></sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="../media/quick-translate.gif" alt="クイック翻訳" width="420"><br><sub><b>クイック翻訳</b></sub></td>
    <td align="center" width="50%"><img src="../media/flashcards.gif" alt="単語カード" width="420"><br><sub><b>単語カード</b></sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="../media/grammar.gif" alt="文法フィードバック" width="420"><br><sub><b>文法フィードバック</b></sub></td>
    <td align="center" width="50%"><img src="../media/analyze.gif" alt="分析" width="420"><br><sub><b>分析</b></sub></td>
  </tr>
  <tr>
    <td align="center" colspan="2"><img src="../media/writing.gif" alt="ライティング" width="420"><br><sub><b>ライティング</b></sub></td>
  </tr>
</table>

</details>

## インストール

[macOS (.dmg)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-macOS-arm64.dmg) · [Windows (.exe)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-Windows-x64.exe) · [Linux (AppImage)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-Linux-x64.AppImage) · [Linux (.deb)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-Linux-x64.deb) · [その他のファイルとチェックサム](https://github.com/pikann/engclaw/releases/latest)

上のリンクからお使いの OS 用ファイルを入手してください。初めて採点するとき、Engclaw はモデルの名前・サイズ・ライセンスを表示し、ダウンロード前に確認します。

### 動作環境

|                     |                                  |
| ------------------- | -------------------------------- |
| **macOS**           | Apple Silicon（arm64）のみ       |
| **Windows / Linux** | x64                              |
| **ディスク容量**    | 音声モデル約 1.5 GB とアプリ本体 |
| **メモリ**          | 8 GB 以上を推奨                  |

## 採点の仕組み

処理はすべてあなたのパソコン上で行われます。モデルが録音の音素を認識し、espeak-ng が期待される音素を作り、両者を比較して違いを示します。100 点満点の点数は目安であり、試験ではありません。

## プライバシー

- サーバーもアカウントもテレメトリーもありません。
- 録音、履歴、設定はお使いの端末に保存されます。
- 通信は必要なときだけです：Hugging Face からのモデル取得、選んだ YouTube 動画、GitHub の更新確認（オフにできます）、Wikimedia の画像（オフにできます）、設定した場合の AI プロバイダー。

## YouTube

公式プレーヤー外で字幕や音声を取得すると YouTube の利用規約に反する場合があります。この機能は個人の学習目的に限られ、利用の責任はあなたにあります。Engclaw は YouTube や Google と提携していません。

## ドキュメント

- [ユーザーガイド](../user-guide.md) (English)
- [コントリビュート](../../CONTRIBUTING.md) (English)

## ライセンス

[`GPL-3.0-or-later`](../../LICENSE): GNU GPL v3.0 以降。 [MODEL_LICENSES.md](../../MODEL_LICENSES.md) · [THIRD_PARTY_LICENSES.md](../../THIRD_PARTY_LICENSES.md)
