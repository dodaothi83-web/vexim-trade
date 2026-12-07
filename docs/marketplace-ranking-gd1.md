# Xếp hạng lưới tự nhiên — GĐ1 + GĐ2 (đã dựng)

> Đặc tả đầy đủ + mô phỏng kéo trọng số nằm ở phiên bản `docs/marketplace-ranking-spec.md`
> và `docs/marketplace-ranking-simulator.html` (sandbox kia). Bản ghi này chỉ chốt phần
> đã land vào code và các quyết định còn mở. Các đoạn GĐ1/GĐ2 dưới đây ghi lịch sử
> của lưới danh mục; xếp hạng tìm kiếm hiện dùng quy tắc riêng trong
> `docs/search-ranking-phase02.md` (độ khớp trước, rồi vòng NCC).

> **Cập nhật 12/2026 — bỏ ưu tiên xác thực.** Chủ dự án quyết định: xác thực không còn cộng điểm
> hay chia tầng trong xếp hạng công khai ("Equal visibility. Transparent verification. Competitive
> capability."). Lưới danh mục, tìm kiếm, gợi ý tương tự dùng `compareMarketplaceProducts` /
> `rankMarketplaceProducts`: không có tầng B2, `MARKETPLACE_RANKING_WEIGHTS` = trustAlive 0,
> offerAlive 30, structuredMatch 15, dataCompleteness 15, service 10 (điểm hồ sơ giữ nguyên).
> Tìm kiếm vẫn theo độ khớp trước, rồi vòng NCC; trang danh mục vẫn so le NCC; trang chủ luân phiên
> theo giờ không theo tầng (`rotateForWindow`). Không có trần số sản phẩm/NCC. Dữ liệu và quy trình
> duyệt xác minh không đổi. `compareRankedProducts` (mặc định có tầng) và `SPEC_RANKING_WEIGHTS`
> chỉ còn để đối chiếu/mô phỏng. Các mục "tầng cứng" bên dưới là lịch sử.

## Hiện trạng trước GĐ1

`lib/public/product-catalog.ts` lọc 4 cổng cứng (NCC published · sản phẩm đã duyệt ·
`ready_for_buyer` · ảnh buyer-shareable còn hiệu lực · đúng danh mục) rồi sort:

```
verificationCount DESC → tên A-Z (localeCompare mặc định) → thứ tự vào (sort ổn định)
```

`verificationCount` = số cấp xác minh được duyệt độc lập (`approvedVerificationSteps`),
có L3 thiếu L2 vẫn tính 2/3. Sau đó `arrangeSupplierProducts`
(`lib/public/supplier-product-order.ts`) xen kẽ (round-robin) toàn bộ thẻ của mọi NCC,
không còn trần số thẻ — ai cũng được hiện đủ, chỉ rải ra thay vì dồn đầu danh sách.
`docs/sponsored-listing-spec.md` mục 5: lưới tự nhiên không bán vị trí, không xếp theo
giờ cập nhật; vùng đẩy tài trợ xoay cửa sổ 10 phút, tách khỏi lưới tự nhiên.

## GĐ1 đã land (commit trên branch arena/7a2251cc)

- `lib/public/ranking.ts` — hàm thuần, **không import, không đọc đồng hồ, không trạng thái**:
  - `rankingTier` (B2): tầng xác minh 3/2/1/0, CỨNG — không cộng dồn điểm qua tầng.
  - `rankingScore` (B3): 5 nhóm tín hiệu × trọng số, tổng mục tiêu 100
    (`SPEC_RANKING_WEIGHTS` = 30/30/15/15/10, **chưa bật**).
  - `compareRankedProducts` / `rankPublicCategoryProducts`: tầng → điểm → tên A-Z →
    giữ thứ tự vào. `fnv1a` xuất sẵn cho B4 nhưng GĐ1 không dùng để giữ lời hứa tái tạo.
  - `ZERO_RANKING_WEIGHTS` mặc định — **output giống hệt sort hiện tại**.
- `lib/public/product-catalog.ts` gọi `rankPublicCategoryProducts` thay sort inline.
- `scripts/check-marketplace-ranking.mjs` — property test 400 hoán vị có hạt giống:
  trọng số 0 tái tạo đúng thứ tự cũ; tầng cứng; điểm chỉ so trong tầng; hàm thuần
  không đổi mảng vào; băm deterministic.
- `scripts/check-buyer-product-discovery.mjs` bơm ranking.ts thật vào mock để đường
  xếp hạng mới chạy trong kiểm tích hợp sẵn.

## Định nghĩa 5 tín hiệu (B3) — toàn bộ boolean/tỷ lệ từ server, không đếm ký tự

| Nhóm | Trọng số mục tiêu | Tín hiệu | Nguồn |
|---|---|---|---|
| Tin cậy còn hiệu lực | 30 | số bước xác minh **còn hiệu lực** / 3 | `card.evidenceValidSteps` — GĐ2 đã nối evidence (xem dưới) |
| Chào hàng còn giá trị | 30 | giá còn công khai (cổng giá đã kiểm opt-in + consent ≤ 180 ngày + `price_valid_until`) | `card.price != null` |
| Độ khớp có cấu trúc | 15 | khớp grade/tỉnh của bộ lọc buyer đang áp; không lọc thì thưởng việc đã khai grade | `card.grade`, `card.province` + ngữ cảnh filter |
| Đầy đủ dữ liệu | 15 | grade · giá · MOQ · thời gian giao · incoterm · có ảnh (6 mục) | trường có cấu trúc của thẻ |
| Dịch vụ | 10 | OEM / ODM / mẫu | `oem`, `odm`, `samples` |

Chống gaming (giữ nguyên hạn của đặc tả): không dùng `updated_at`/độ mới, không CTR,
không đếm ký tự, tiền không chạm lưới tự nhiên (vùng đẩy tách riêng, xoay 10 phút).

"Điểm hồ sơ" kiểu Alibaba được trả lời ở đây: chính là nhóm **Đầy đủ dữ liệu 15/100**,
tính server-side, chỉ là một tín hiệu trong cùng tầng xác minh; NCC thấy lời nhắc
"còn thiếu N mục", không vòng tròn 0-5, không sao, không Premium.

## Ba quyết định đã chốt ở GĐ2

1. **Tầng xác minh cứng trong lưới danh mục?** — GIỮ CỨNG (B2 vẫn là bậc đầu của comparator). Chứng nhận
   hết hạn đến mấy cũng không hạ tầng: NCC 3/3 hết hạn cả 3 bước vẫn đứng trên NCC 2/3
   dữ liệu đẹp (script đã kiểm cả vectơ này). Tìm kiếm có thêm bậc độ khớp và vòng NCC trước comparator.
2. **Chứng nhận hết hạn** — TRỪ một tín hiệu xếp hạng riêng khi NCC đã được duyệt xác thực doanh nghiệp và tất cả chứng nhận đã duyệt đều quá hạn; KHÔNG thu hồi quyết định ĐKKD, cũng KHÔNG đưa vào cổng ẩn. Lý do: đổi cổng là thay đổi hiển thị lớn, cần số liệu quay lại từ cron nhắc hết hạn 60/30/7/1 ngày trước khi tính; trừ điểm là hồi phục được khi gia hạn, còn giấu listing thì NCC không biết đường nào mà sửa.
3. **Route `/search`** — ĐÃ LÀM (xem dưới).

## GĐ2 đã land

- **Evidence còn hiệu lực** (`evidenceValidVerificationSteps` trong ranking.ts, thuần,
  nhận `today` làm tham số để không đọc đồng hồ):
  - L2/L3 là xác minh theo sự kiện → đã duyệt là còn hiệu lực, không có khái niệm hết hạn.
  - L1 duyệt xác thực doanh nghiệp dựa trên ĐKKD. Tách biệt với kết quả này, ranking chỉ trừ
    một tín hiệu khi NCC đã duyệt L1, có chứng nhận đã duyệt (`review_status === "approved"`,
    không bị `staff_hidden`) và TẤT CẢ đều quá hạn (`valid_until` dạng YYYY-MM-DD < today).
  - Fail-open có chủ đích: NCC legacy không có chứng nhận nào, chứng nhận bị ẩn hết,
    `valid_until` thiếu/sai dạng → không trừ. Lỗi đọc dữ liệu hiện được báo thay vì
    giả làm danh sách rỗng. Cổng hiển thị công khai vẫn là chuyện riêng của `publicSupplierCertificates` (publicly_visible,
    file media, holder); đây chỉ đo độ tin cậy.
  - `publicly_visible` KHÔNG ảnh hưởng evidence — đó là lựa chọn hiển thị, không phải
    độ tin cậy.
- **Nối vào pipeline**: `listPublicCategoryProducts` đọc chứng nhận theo
  NCC đã duyệt L1, tính `evidenceValidSteps` cho từng thẻ. Dữ liệu được chia lô
  theo adapter và cache trong yêu cầu; lỗi đọc được báo, không giả làm chưa có chứng nhận.
- **Bật trọng số đặc tả**: trang danh mục truyền `SPEC_RANKING_WEIGHTS` (30/30/15/15/10)
  vào `rankPublicCategoryProducts`. Tầng vẫn cứng nên bật điểm chỉ đổi thứ tự TRONG
  TẦNG; `ZERO_RANKING_WEIGHTS` vẫn tái tạo đúng sort cũ (property test giữ nguyên).
- **Route `/search`** hiện hỗ trợ tiếng Việt/Anh, phân trang và dùng độ khớp từ khoá
  trước tầng. Quy tắc vòng NCC, các trường công khai, giới hạn và kiểm thử mới nhất
  được ghi tại `docs/search-ranking-phase02.md`; không thay công thức điểm lưới danh mục.
- **Kiểm**: `check-marketplace-ranking.mjs` thêm rule evidence + trustAlive + tầng vẫn
  cứng trước evidence; `check-buyer-product-discovery.mjs` thêm mock `listCertificates`
  + assert hết hạn trừ đúng 1 bước mà listing vẫn hiện đủ.

## Còn mở cho GĐ3 (nếu làm tiếp)

- Truyền filter grade/tỉnh đang chọn từ `CategoryProductGrid` (client) vào ngữ cảnh
  xếp hạng để structuredMatch có filter thật — hiện lọc xảy ra sau xếp hạng ở client.
- Bật `fnv1a` cho hoà tuyệt đối khi cần thứ tự không phụ thuộc thứ tự đọc từ CSDL.
- Theo dõi số liệu thực tế sau khi bật 30/30/15/15/10 để hiệu chỉnh nếu cần.

## B4 đã bật: luân phiên khi hoà (trang danh mục)

Nhiều nhà cung cấp hoàn tất cả 3 bước xác minh và điền đủ hồ sơ sẽ cùng đạt điểm tối đa.
Trước đây những thẻ hoà này xếp theo tên A-Z, nên tên bắt đầu bằng chữ A luôn đứng đầu và
nhà cung cấp có lý do đổi tên sản phẩm để leo hạng.

- Trang danh mục truyền `tieBreak = { window: categoryTieWindow(Date.now()) }` vào
  `compareRankedProducts`. Chỉ thẻ cùng tầng, cùng điểm đổi chỗ; khoá là `rankingTieKey`
  (FNV-1a + fmix32 trên `id:ngày`), không xoay vòng tròn nên không khoá vào thứ trong tuần.
- Cửa sổ dài một ngày UTC (`CATEGORY_TIE_ROTATION_HOURS = 24`) để phân trang và việc so sánh
  trong một buổi không bị đảo giữa chừng. Trang chủ có luân phiên riêng theo giờ
  (`lib/public/supplier-product-order.ts`).
- Trang tìm kiếm truyền cùng `tieBreak`: trong cùng mức khớp từ khoá, thẻ cùng tầng, cùng điểm
  cũng luân phiên theo ngày.
- Không truyền `tieBreak` thì vẫn tên A-Z, nên `ZERO_RANKING_WEIGHTS` vẫn tái tạo thứ tự cũ.
- Kiểm tra: `scripts/check-marketplace-ranking.mjs` mục B4 (360 ngày mô phỏng, thẻ điểm thấp
  hơn đặt tên "AAA" vẫn đứng sau, mỗi thẻ hoà đứng đầu gần đều).
