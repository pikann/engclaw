<!-- Summary of ../../README.md. Corrections by native speakers are welcome. -->

<p align="center">
  <img src="../../apps/desktop/build/icon.svg" alt="Engclaw" width="128" height="128">
</p>

<h1 align="center">Engclaw</h1>

[English](../../README.md) · Tiếng Việt · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Italiano](README.it.md) · [Polski](README.pl.md) · [Русский](README.ru.md) · [Українська](README.uk.md) · [Türkçe](README.tr.md) · [Bahasa Indonesia](README.id.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · [한국어](README.ko.md)

> Đây là bản tóm tắt bằng tiếng Việt. Bản đầy đủ và được cập nhật là [README tiếng Anh](../../README.md).

_Không đủ tiền học một khóa tiếng Anh, nên mình tự làm một cái. Miễn phí, mã nguồn mở, và không bao giờ thở dài vì âm “th” của bạn. Cảnh báo trước: nó chấm điểm khá gắt._

[macOS (.dmg)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-macOS-arm64.dmg) · [Windows (.exe)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-Windows-x64.exe) · [Linux (AppImage)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-Linux-x64.AppImage) · [Linux (.deb)](https://github.com/pikann/engclaw/releases/latest/download/Engclaw-Linux-x64.deb) · [Các tệp khác và mã kiểm tra](https://github.com/pikann/engclaw/releases/latest)

![Giới thiệu Engclaw: luyện tập, shadowing, trò chơi, học IPA, từ điển, hội thoại, dịch và dịch nhanh.](../media/tour.gif)

[Tải video (MP4, 1080p, 74 giây)](../media/tour.mp4)

Engclaw là ứng dụng máy tính mã nguồn mở (macOS, Windows, Linux) để luyện phát âm tiếng Anh. Ứng dụng chấm cách bạn nói một câu so với câu mẫu, theo từng âm, và cho bạn luyện nói đuổi theo video YouTube. Có thể chọn học tiếng Anh hoặc tiếng Trung (Trung Quốc).

- **Luyện tập**: đọc to một câu hoặc nói tự do, rồi xem âm, từ và ngữ điệu nào cần sửa.
- **Shadowing**: lặp lại các câu trong video YouTube có bản chép lời, hoặc tự kiểm tra bằng chép chính tả.
- **Trò chơi phát âm**: vượt từng chương một từ một và thu thập sao.
- **Học IPA**: học từng âm tiếng Anh, bằng tai và bằng giọng.
- **Từ điển**: tra từ kèm IPA, gốc từ, họ từ và ôn bằng thẻ ghi nhớ.
- **Dịch** (tùy chọn): dịch với nhiều lựa chọn, hoặc sửa câu, qua nhà cung cấp AI của bạn.
- **Hội thoại** (tùy chọn): nói chuyện với trợ lý AI qua nhà cung cấp bạn tự cấu hình.

<table>
  <tr>
    <td align="center" colspan="2"><img src="../media/practice.gif" alt="Luyện tập" width="760"><br><sub><b>Luyện tập</b></sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="../media/ipa.gif" alt="Học IPA" width="420"><br><sub><b>Học IPA</b></sub></td>
    <td align="center" width="50%"><img src="../media/coaching.gif" alt="Phản hồi trong hội thoại" width="420"><br><sub><b>Phản hồi trong hội thoại</b></sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="../media/translate.gif" alt="Dịch" width="420"><br><sub><b>Dịch</b></sub></td>
    <td align="center" width="50%"><img src="../media/dictionaries.gif" alt="Từ điển tải về" width="420"><br><sub><b>Từ điển tải về</b></sub></td>
  </tr>
  <tr>
    <td align="center" colspan="2"><img src="../media/quick-translate.gif" alt="Dịch nhanh" width="760"><br><sub><b>Dịch nhanh</b></sub></td>
  </tr>
</table>

## Cách chấm phát âm

Mọi thứ chạy trên máy bạn: một mô hình nhận dạng âm vị nghe bản ghi, espeak-ng tạo các âm mong đợi của câu, hai chuỗi được so sánh và mỗi chỗ sai được đánh dấu. Điểm trên 100 chỉ là công cụ hỗ trợ, không phải bài thi.

## Quyền riêng tư

- Không máy chủ, không tài khoản, không thu thập dữ liệu từ xa.
- Bản ghi âm, lịch sử và cài đặt được lưu trên máy bạn.
- Ứng dụng chỉ kết nối mạng khi cần: tải mô hình từ Hugging Face, video YouTube bạn chọn, kiểm tra cập nhật trên GitHub (tắt được), hình minh họa từ Wikimedia (tắt được) và nhà cung cấp AI nếu bạn thiết lập.

## Yêu cầu

|                     |                                                    |
| ------------------- | -------------------------------------------------- |
| **macOS**           | Chỉ Apple Silicon (arm64)                          |
| **Windows / Linux** | x64                                                |
| **Dung lượng đĩa**  | Khoảng 1,5 GB cho mô hình giọng nói, cộng ứng dụng |
| **Bộ nhớ**          | Nên có từ 8 GB RAM                                 |

## Cài đặt

Tải tệp cho hệ điều hành của bạn ở các liên kết phía trên. Lần đầu dùng tính năng chấm điểm, Engclaw hiển thị tên, dung lượng và giấy phép của mô hình rồi hỏi trước khi tải.

## YouTube

Lấy phụ đề và âm thanh ngoài trình phát chính thức có thể trái Điều khoản dịch vụ của YouTube. Tính năng này chỉ dành cho mục đích cá nhân, giáo dục, và bạn chịu trách nhiệm khi sử dụng. Engclaw không liên kết với YouTube hay Google.

## Tài liệu

- [Hướng dẫn sử dụng](../user-guide.md) (English)
- [Đóng góp](../../CONTRIBUTING.md) (English)

## Giấy phép

[`GPL-3.0-or-later`](../../LICENSE): GNU GPL phiên bản 3.0 trở lên. [MODEL_LICENSES.md](../../MODEL_LICENSES.md) · [THIRD_PARTY_LICENSES.md](../../THIRD_PARTY_LICENSES.md)
