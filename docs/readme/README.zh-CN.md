<!-- Summary of ../../README.md. Corrections by native speakers are welcome. -->

<p align="center">
  <img src="../../apps/desktop/build/icon.svg" alt="Engclaw" width="128" height="128">
</p>

<h1 align="center">Engclaw</h1>

[English](../../README.md) · [Tiếng Việt](README.vi.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Italiano](README.it.md) · [Polski](README.pl.md) · [Русский](README.ru.md) · [Українська](README.uk.md) · [Türkçe](README.tr.md) · [Bahasa Indonesia](README.id.md) · 简体中文 · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · [한국어](README.ko.md)

> 这是中文简介。完整且最新的版本请见[英文版 README](../../README.md)。

_上不起英语课，于是我自己做了一个。免费、开源，而且从不对你的 “th” 叹气。提醒：它打分很严。_

[macOS (.dmg)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-macOS-arm64.dmg) · [Windows (.exe)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-Windows-x64.exe) · [Linux (AppImage)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-Linux-x64.AppImage) · [Linux (.deb)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-Linux-x64.deb) · [其他文件和校验和](https://github.com/pikann/engclaw/releases/latest)

![Engclaw 功能总览：练习、影子跟读、游戏、IPA 学习、词典、对话、翻译和快速翻译。](../media/tour.gif)

[下载视频（MP4，1080p，74 秒）](../media/tour.mp4)

Engclaw 是一款开源桌面应用（macOS、Windows、Linux），用于练习英语发音。它按音素对比你读句子与参考音的差异并打分，还能用 YouTube 视频做影子跟读。学习语言可选英语或中文（中国大陆）。

- **练习**：朗读句子或自由表达，查看需要纠正的音、词和语调。
- **影子跟读**：跟读带字幕的 YouTube 视频句子，或用听写自测。
- **发音游戏**：逐词闯关，收集星星。
- **学习 IPA**：用耳朵和嗓音逐个掌握英语音素。
- **词典**：查询带音标、词根和词族的单词，并用闪卡复习。
- **翻译**（可选）：通过你的 AI 服务商翻译并给出多个选项，或修改句子。
- **对话**（可选）：通过你自行配置的服务商与 AI 口语伙伴交谈。

<table>
  <tr>
    <td align="center" colspan="2"><img src="../media/practice.gif" alt="练习" width="760"><br><sub><b>练习</b></sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="../media/ipa.gif" alt="学习 IPA" width="420"><br><sub><b>学习 IPA</b></sub></td>
    <td align="center" width="50%"><img src="../media/coaching.gif" alt="对话中的发音反馈" width="420"><br><sub><b>对话中的发音反馈</b></sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="../media/translate.gif" alt="翻译" width="420"><br><sub><b>翻译</b></sub></td>
    <td align="center" width="50%"><img src="../media/dictionaries.gif" alt="可下载的词典" width="420"><br><sub><b>可下载的词典</b></sub></td>
  </tr>
  <tr>
    <td align="center" colspan="2"><img src="../media/quick-translate.gif" alt="快速翻译" width="760"><br><sub><b>快速翻译</b></sub></td>
  </tr>
</table>

## 评分原理

一切都在你的电脑上运行：模型识别录音中的音素，espeak-ng 生成应有的音素，两者比对并标出每处差异。百分制分数只是辅助，并非考试。

## 隐私

- 无服务器、无账号、无遥测。
- 录音、历史记录和设置都保存在本机。
- 仅在需要时联网：从 Hugging Face 下载模型、获取你选择的 YouTube 视频、在 GitHub 检查更新（可关闭）、从 Wikimedia 获取插图（可关闭），以及你配置的 AI 服务商。

## 系统要求

|                     |                                 |
| ------------------- | ------------------------------- |
| **macOS**           | 仅支持 Apple Silicon（arm64）   |
| **Windows / Linux** | x64                             |
| **磁盘空间**        | 语音模型约 1.5 GB，另加应用本身 |
| **内存**            | 建议 8 GB 及以上                |

## 安装

通过上方链接下载适合你系统的文件。首次使用评分功能时，Engclaw 会显示模型名称、大小和许可证，并在下载前征求同意。

## YouTube

在官方播放器之外获取字幕和音频可能违反 YouTube 服务条款。该功能仅限个人学习使用，使用方式由你自行负责。Engclaw 与 YouTube 和 Google 没有任何关联。

## 文档

- [用户指南](../user-guide.md) (English)
- [参与贡献](../../CONTRIBUTING.md) (English)

## 许可证

[`GPL-3.0-or-later`](../../LICENSE): GNU GPL v3.0 或更高版本。 [MODEL_LICENSES.md](../../MODEL_LICENSES.md) · [THIRD_PARTY_LICENSES.md](../../THIRD_PARTY_LICENSES.md)
