<!-- Summary of ../../README.md. Corrections by native speakers are welcome. -->

<p align="center">
  <img src="../../apps/desktop/build/icon.svg" alt="Engclaw" width="128" height="128">
</p>

<h1 align="center">Engclaw</h1>

[English](../../README.md) · [Tiếng Việt](README.vi.md) · [Español](README.es.md) · Português (Brasil) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Italiano](README.it.md) · [Polski](README.pl.md) · [Русский](README.ru.md) · [Українська](README.uk.md) · [Türkçe](README.tr.md) · [Bahasa Indonesia](README.id.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · [한국어](README.ko.md)

> Este é um resumo em português. A versão completa e atualizada é [o README em inglês](../../README.md).

_Não dava para pagar um curso de inglês, então criei um. Grátis, de código aberto e nunca suspira com o seu “th”. Aviso: ele avalia com rigor._

[macOS (.dmg)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-macOS-arm64.dmg) · [Windows (.exe)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-Windows-x64.exe) · [Linux (AppImage)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-Linux-x64.AppImage) · [Linux (.deb)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-Linux-x64.deb) · [Outros arquivos e somas de verificação](https://github.com/pikann/engclaw/releases/latest)

![Um passeio pelo Engclaw: prática, shadowing, jogo, AFI, dicionários, conversa, tradução e tradução rápida.](../media/tour.gif)

[Baixar o vídeo (MP4, 1080p, 74 segundos)](../media/tour.mp4)

Engclaw é um aplicativo de desktop de código aberto (macOS, Windows, Linux) para praticar a pronúncia do inglês. Ele avalia como você diz uma frase em relação a uma referência, som por som, e permite fazer shadowing com vídeos do YouTube. Dá para aprender inglês ou chinês (China).

- **Prática**: leia em voz alta ou fale livremente e veja quais sons, palavras e entonação corrigir.
- **Shadowing**: repita frases de um vídeo do YouTube com transcrição, ou teste-se com ditado.
- **Jogo de pronúncia**: passe de capítulo palavra por palavra e ganhe estrelas.
- **Aprender IPA**: aprenda os sons do inglês um a um, pelo ouvido e pela voz.
- **Dicionário**: pesquise palavras com IPA, raízes e famílias e estude com cartões.
- **Traduzir** (opcional): traduza com várias opções ou corrija uma frase com seu provedor de IA.
- **Conversar** (opcional): fale com um agente de IA por um provedor que você configurar.

<table>
  <tr>
    <td align="center" colspan="2"><img src="../media/practice.gif" alt="Prática" width="760"><br><sub><b>Prática</b></sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="../media/ipa.gif" alt="Aprender IPA" width="420"><br><sub><b>Aprender IPA</b></sub></td>
    <td align="center" width="50%"><img src="../media/coaching.gif" alt="Correções na conversa" width="420"><br><sub><b>Correções na conversa</b></sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="../media/translate.gif" alt="Traduzir" width="420"><br><sub><b>Traduzir</b></sub></td>
    <td align="center" width="50%"><img src="../media/dictionaries.gif" alt="Dicionários para baixar" width="420"><br><sub><b>Dicionários para baixar</b></sub></td>
  </tr>
  <tr>
    <td align="center" colspan="2"><img src="../media/quick-translate.gif" alt="Tradução rápida" width="760"><br><sub><b>Tradução rápida</b></sub></td>
  </tr>
</table>

## Como a avaliação funciona

Tudo roda no seu computador: um modelo reconhece os sons da gravação, o espeak-ng gera os sons esperados, eles são comparados e cada diferença é marcada. A nota de 0 a 100 é um apoio, não uma prova.

## Privacidade

- Sem servidor, sem conta, sem telemetria.
- Suas gravações, histórico e configurações ficam no seu computador.
- A rede só é usada quando necessário: baixar modelos do Hugging Face, o vídeo do YouTube que você escolher, verificar atualizações no GitHub (pode desativar), imagens do Wikimedia (pode desativar) e seu provedor de IA, se configurar um.

## Requisitos

|                     |                                                           |
| ------------------- | --------------------------------------------------------- |
| **macOS**           | Somente Apple Silicon (arm64)                             |
| **Windows / Linux** | x64                                                       |
| **Espaço em disco** | Cerca de 1,5 GB para os modelos de voz, mais o aplicativo |
| **Memória**         | Recomendado 8 GB de RAM ou mais                           |

## Instalação

Baixe o arquivo do seu sistema pelos links acima. No primeiro uso da avaliação, o Engclaw mostra nome, tamanho e licença dos modelos e pergunta antes de baixar.

## YouTube

Obter legendas e áudio fora do player oficial pode violar os Termos de Serviço do YouTube. O recurso é apenas para uso pessoal e educacional, e você é responsável pelo uso. O Engclaw não é afiliado ao YouTube nem ao Google.

## Documentação

- [Guia do usuário](../user-guide.md) (English)
- [Contribuir](../../CONTRIBUTING.md) (English)

## Licença

[`GPL-3.0-or-later`](../../LICENSE): GNU GPL v3.0 ou posterior. [MODEL_LICENSES.md](../../MODEL_LICENSES.md) · [THIRD_PARTY_LICENSES.md](../../THIRD_PARTY_LICENSES.md)
