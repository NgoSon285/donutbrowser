# SMUSE Studio

Công cụ chạy trên máy để tạo ảnh/video bằng **muse.ai** với tài khoản của chính bạn. Cookie không rời khỏi máy.
Chrome được điều khiển qua Playwright; kết quả lưu vào `out/<dự-án>/`.

## Chạy

```bash
npm install          # lần đầu
npm run build        # build giao diện (web/dist)
npm start            # http://127.0.0.1:7788
```

Phát triển giao diện (hot reload): `npm run dev` → mở http://localhost:5173 (API tự proxy sang :7788).

Lần đầu / khi cookie hết hạn: muse.ai → Cookie-Editor → Export JSON → trong app bấm **Cập nhật cookie**.

## Scripts

| Lệnh | Việc |
|---|---|
| `npm run dev` | server (tự restart khi sửa `server/`) + Vite dev server |
| `npm run build` | typecheck + build UI |
| `npm start` | server phục vụ API + UI đã build |
| `npm run start-all` | kiểm tra Donut, mở SUpload nếu chưa chạy (thư mục `../SUpload` hoặc `SUPLOAD_DIR`), rồi mở SMUSE; Ctrl+C tắt những gì nó đã mở. Thêm `-- --supload` để luôn mở SUpload |
| `npm test` | unit test (`node:test`) |
| `npm run typecheck` | kiểm tra TypeScript của web |
| `npm run cli -- "prompt" [-i ảnh.jpg]` | chạy không cần UI (`-f prompts.txt` cho nhiều dòng) |

## Cấu trúc

```
server/                   Node (ESM, không framework)
├── index.mjs             entry: HTTP server, CSRF guard, routing
├── cli.mjs               chạy từ dòng lệnh
├── config.mjs            đường dẫn, cổng, timeout
├── lib/                  http (router), log, paths (safePath, slug)
├── store/db.mjs          data.json + bus sự kiện
├── muse/                 điều khiển muse.ai: cookies, browser, job
├── media/ffmpeg.mjs      khung cuối, ghép video
├── services/             prompts, worker (hàng đợi 1 job/lần), storyboards
└── routes/               projects, jobs, storyboards, account (state/SSE/cookie), files
web/                      Vite + React 19 + TypeScript + Tailwind v4 + shadcn/ui
└── src/
    ├── components/ui/    shadcn: button, dialog, tabs, dropdown-menu, …
    ├── components/       image-drop, media-viewer, status-badge, empty-state
    ├── features/         projects, composer, gallery, storyboards, queue, account
    ├── hooks/            use-smuse (store + SSE), use-theme
    └── lib/              api, types, script (tách kịch bản), utils
test/                     node:test (server + web/lib)
```

Dữ liệu chạy (không commit): `data.json`, `profile/` (Chrome), `out/`, `uploads/`, `cookies.json`, `donut-key.txt`, `accounts/`, `backups/`.

## Chạy qua đêm không cần trông

- **Tự thử lại:** Donut chưa mở, profile Donut đang bận, hay Chrome/mạng chập chờn thì SMUSE tự mở lại trình duyệt của tài khoản sau 1, 2, 4… tối đa 15 phút. Lỗi do cài đặt (sai token, Donut trả 402, profile đã xoá, cookie hết hạn) thì chờ bạn sửa.
- **Sao lưu:** mỗi ngày một bản `data.json` vào `backups/`, giữ 14 bản gần nhất. Cookie và API key không nằm trong bản sao lưu.

## Kiểm tra hệ thống

Nút ống nghe trên thanh bên kiểm tra mọi thứ một đêm chiến dịch cần, kèm cách sửa: cookie và đăng nhập của từng tài khoản, kết nối và profile Donut, ffmpeg, khoá AI, và các Page trong SUpload. Nút này chỉ đọc trạng thái, không mở trình duyệt và không đăng gì.

## Nhiều tài khoản muse.ai

Mỗi tài khoản có cookie, trình duyệt và hàng đợi riêng, nên các tài khoản chạy song song. *Số video chạy cùng lúc* trong Cài đặt tính cho từng tài khoản.

- Thanh bên → **Thêm tài khoản muse.ai** (hoặc **Quản lý N tài khoản**): đặt tên, chọn trình duyệt, dán cookie của tài khoản đó.
- Đầu trang dự án → chọn tài khoản cho dự án. Dự án con của chiến dịch dùng tài khoản của dự án gốc. Side chat thuộc về một tài khoản, nên khi đổi tài khoản, dự án sẽ bắt đầu side chat mới.
- Tài khoản chính dùng `cookies.json` và `profile/` như trước. Tài khoản thêm sau dùng `accounts/<id>/`.
- Một tài khoản hết hạn cookie hoặc không mở được trình duyệt thì chỉ job của tài khoản đó phải chờ; các tài khoản khác vẫn chạy.
- CLI: `npm run cli -- "prompt" --account "Tên tài khoản"`.

## Chạy muse.ai trên profile Donut Browser

Mỗi tài khoản có thể dùng Chrome trên máy, hoặc một profile của [Donut Browser](https://github.com/NgoSon285/donutbrowser) với proxy và fingerprint riêng của profile đó.

1. Mở Donut, bật API (Cài đặt → API), chép token.
2. Trong SMUSE: Cài đặt → muse.ai → **Token API Donut**: dán token, bấm Kiểm tra.
3. Quản lý tài khoản → chọn **Donut Browser** và profile cho tài khoản. Mỗi profile Donut chỉ gắn với một tài khoản.

SMUSE gọi `POST /v1/profiles/{id}/run` của Donut để lấy cổng CDP, rồi điều khiển qua Playwright. Cookie muse.ai được nạp vào profile mỗi lần mở. Nếu profile đang mở sẵn, SMUSE dùng luôn và không tắt nó khi xong. Token và địa chỉ Donut chỉ lưu trên máy này, không đồng bộ lên Supabase. Chỉ đổi được trình duyệt của một tài khoản khi tài khoản đó không có job đang chạy.

## Loại video

- **Video affiliate**: AI viết video review từ link sản phẩm (Shopee…). Chiến dịch affiliate tự lấy sản phẩm có hoa hồng, mỗi sản phẩm một video.
- **Vlog đời thường**: AI viết vlog kiểu tự quay, kể một ngày/khoảnh khắc, không bán hàng.
  - Trong tab *Kịch bản* → **AI viết** → chọn *Vlog đời thường*, nhập chủ đề tập.
  - Tab *Chiến dịch* → **Chiến dịch mới** → *Vlog đời thường*: mô tả kênh, nhập chủ đề từng tập (mỗi dòng một tập, thiếu thì AI tự nghĩ thêm, không trùng tập đã làm trong cùng dự án), mô tả vlogger + ảnh khuôn mặt để mọi tập giữ cùng một người. Mỗi tập một dự án con, tự tạo video, tuỳ chọn nhạc nền và tự đăng SUpload.

## Chạy tự động qua đêm

- **Tự chạy lại clip lỗi** (Cài đặt → muse.ai, mặc định 1 lần): clip của kịch bản bị muse.ai trả lỗi tự xếp hàng chạy lại, video vẫn được ghép và đăng.
- **Nội dung bài đăng**: AI viết kèm kịch bản một đoạn caption + hashtag; SUpload đăng nội dung này thay vì chỉ tên kịch bản (sửa được trước khi bấm Tạo & chạy).
- **Đăng cách nhau** (chiến dịch có tự đăng SUpload): mỗi video ghép xong được hẹn giờ đăng sau bài trước N phút (mặc định 60), Page không bị đăng dồn.
- **Tự chạy mỗi ngày** (chiến dịch): mỗi ngày từ giờ đã chọn, app tự thêm N sản phẩm mới / N tập vlog mới và làm video. Cần để app chạy; bấm Dừng để ngưng.
- **Khung giờ đăng** (chiến dịch): chỉ đăng trong khung giờ, vd 7h–23h; video xong lúc đêm được hẹn sang sáng hôm sau.
- **Sửa chiến dịch** (nút bút chì, khi chưa chạy): đổi chủ đề, số video, nhạc, cách đăng… áp dụng cho video chưa tạo; tăng số video để chiến dịch đã xong chạy tiếp.
- **Thông báo** (Cài đặt → Hệ thống → Thông báo trên máy): trình duyệt báo khi video ghép xong, đã đăng/hẹn đăng, chiến dịch xong/lỗi, cookie hết hạn. Không gửi gì ra ngoài.
- **Vlog nhiều tập**: mỗi tập mới biết các tập trước của chiến dịch, không kể lại và có thể nhắc nhẹ cho liền mạch.

## Lưu ý

- Mỗi trình duyệt chỉ một chương trình dùng được (Chrome khoá profile). Không chạy `npm run cli` cho một tài khoản khi server đang chạy job của tài khoản đó.
- Server chỉ nghe `127.0.0.1`, chặn request từ website khác, chỉ phục vụ/xoá file trong `out/` và `uploads/`.
- Selector muse.ai nằm trong `server/muse/browser.mjs` (`SEL`). Meta đổi giao diện thì sửa ở đó.
