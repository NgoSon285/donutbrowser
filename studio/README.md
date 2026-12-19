# Studio: smuse + SUpload trong repo Donut

Hai app **phụ** chạy cạnh Donut Browser, chung một repo. Donut là app chính: nó không phụ thuộc vào thư mục này
(xoá `studio/` thì Donut vẫn cài và chạy bình thường), và SMUSE/SUpload lỗi hay tắt cũng không làm Donut dừng.
Trong Donut, Studio nằm trong menu **⋯ (More)**, không chen vào các chức năng chính trên thanh bên.

Hai app:

| Thư mục | App | Làm gì |
|---|---|---|
| `studio/smuse` | SMUSE Studio (Node + React) | Tạo ảnh/video bằng muse.ai, kịch bản AI, chiến dịch, nhiều tài khoản |
| `studio/supload` | SUpload (Python Flask + React) | Đăng bài lên Facebook Page: Graph API hoặc qua trình duyệt |

Hai app nói chuyện với nhau và với Donut qua HTTP trên máy:

- smuse → SUpload (`http://127.0.0.1:5050`): gửi video đã ghép để đăng.
- smuse, SUpload → Donut (`http://127.0.0.1:10108`): mở profile Donut của tài khoản / Page và điều khiển qua CDP.
  Donut chỉ cho điều khiển profile khi tài khoản Donut có quyền browser automation; nếu không, các app báo lỗi 402
  và vẫn chạy được bằng Chrome trên máy.

## Cài đặt và chạy

Cần: Node.js 22 + pnpm, Rust + [các thư viện Tauri](https://v2.tauri.app/start/prerequisites/), Python 3.10+, ffmpeg.

```bash
pnpm install     # Donut + smuse (npm ci, build giao diện) + SUpload (.venv, pip) trong một lệnh
pnpm start       # Donut (tauri dev), kèm SUpload và SMUSE chạy bên cạnh; đóng Donut hoặc Ctrl+C là tắt hết
```

`pnpm install` không bao giờ hỏng vì phần studio: thiếu Python hay lỗi mạng thì chỉ in ra việc cần làm
(`studio/install.mjs`). Trong CI, hoặc với `DONUT_SKIP_STUDIO=1`, phần studio được bỏ qua. `pnpm start` kiểm tra lại
phần cài đặt trước khi chạy (gần như tức thì khi không có gì đổi), nên sau `git pull` không cần nhớ cài lại.

Lệnh lẻ khi cần: `pnpm studio` chỉ chạy SMUSE + SUpload (không mở Donut), `pnpm studio:install` chỉ cài phần studio.

Trang **Studio** (⋯ → Studio) hiện SMUSE và SUpload ngay trong cửa sổ Donut. Donut mở chúng với
`?embed=donut&theme=dark|light` và gửi `{source: "donut", type: "theme", mode}` khi đổi giao diện; khi nhúng, hai app
ẩn logo và nút đổi giao diện, theo giao diện sáng/tối của Donut (`web/src/lib/embed.ts`, `frontend/src/lib/embed.js`).
Mở thẳng trong trình duyệt thì vẫn như cũ.

## Kiểm thử

Workflow `.github/workflows/studio.yml` chạy test của hai app khi `studio/**` thay đổi; bản `SUpload.exe` build khi bấm
*Run workflow*. Chạy tay: `cd studio/smuse && npm test`, `cd studio/supload && .venv/bin/python -m pytest`.

Mã của hai app nằm ngoài các bước kiểm tra của Donut (biome, typos), vì có công cụ và test riêng.
Chi tiết từng app: `studio/smuse/README.md`, `studio/supload/README.md`.
