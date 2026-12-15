# Studio: smuse + SUpload trong repo Donut

Hai app chạy cạnh Donut Browser, chung một repo:

| Thư mục | App | Làm gì |
|---|---|---|
| `studio/smuse` | SMUSE Studio (Node + React) | Tạo ảnh/video bằng muse.ai, kịch bản AI, chiến dịch, nhiều tài khoản |
| `studio/supload` | SUpload (Python Flask + React) | Đăng bài lên Facebook Page: Graph API hoặc qua trình duyệt |

Hai app nói chuyện với nhau và với Donut qua HTTP trên máy:

- smuse → SUpload (`http://127.0.0.1:5050`): gửi video đã ghép để đăng.
- smuse, SUpload → Donut (`http://127.0.0.1:10108`): mở profile Donut của tài khoản / Page và điều khiển qua CDP.
  Donut chỉ cho điều khiển profile khi tài khoản Donut có quyền browser automation; nếu không, các app báo lỗi 402
  và vẫn chạy được bằng Chrome trên máy.

## Cài đặt (một lần)

```bash
pnpm studio:install                      # smuse: npm ci + build giao diện
cd studio/supload && python3 -m venv .venv && .venv/bin/pip install -r requirements.txt   # SUpload
```

Windows (SUpload): `python -m venv .venv` rồi `.venv\Scripts\pip install -r requirements.txt`.
Cần thêm ffmpeg cho smuse (ghép video, nối clip).

## Chạy

```bash
pnpm studio      # mở SUpload (nếu chưa chạy) rồi SMUSE: http://127.0.0.1:7788
```

Ctrl+C tắt những gì lệnh này đã mở. Mở Donut Browser riêng như bình thường.

Trong Donut, trang **Studio** (thanh bên trái) hiện SMUSE và SUpload ngay trong cửa sổ Donut. Donut mở chúng với
`?embed=donut&theme=dark|light` và gửi `{source: "donut", type: "theme", mode}` khi đổi giao diện; khi nhúng, hai app
ẩn logo và nút đổi giao diện, theo giao diện sáng/tối của Donut (`web/src/lib/embed.ts`, `frontend/src/lib/embed.js`).
Mở thẳng trong trình duyệt thì vẫn như cũ.

## Kiểm thử

Workflow `.github/workflows/studio.yml` chạy test của hai app khi `studio/**` thay đổi; bản `SUpload.exe` build khi bấm
*Run workflow*. Chạy tay: `cd studio/smuse && npm test`, `cd studio/supload && .venv/bin/python -m pytest`.

Mã của hai app nằm ngoài các bước kiểm tra của Donut (biome, typos), vì có công cụ và test riêng.
Chi tiết từng app: `studio/smuse/README.md`, `studio/supload/README.md`.
