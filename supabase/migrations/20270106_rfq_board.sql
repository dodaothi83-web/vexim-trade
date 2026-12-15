-- Bảng "Yêu cầu mua hàng" (15/12/2026): RFQ chung người mua đồng ý đăng ẩn danh, Vexim duyệt rồi
-- mới hiện cho nhà cung cấp. Bài đăng là BẢN SAO đã ẩn danh do nhân viên duyệt, không đọc thẳng RFQ,
-- nên tên công ty, người liên hệ, email, điện thoại, website, tệp đính kèm không bao giờ có ở đây.
-- Thứ tự hiển thị chỉ theo thời gian đăng; gói dịch vụ và xác thực không ảnh hưởng.
begin;

create table if not exists public.rfq_board_posts (
  id uuid primary key default gen_random_uuid(),
  rfq_id uuid not null unique references public.rfqs(id) on delete cascade,
  status text not null default 'draft' check (status in ('draft','published','rejected','closed')),
  buyer_label text not null default '' check (char_length(buyer_label) <= 120),
  title text not null default '' check (char_length(title) <= 200),
  description text not null default '' check (char_length(description) <= 2000),
  category_slug text,
  quantity_label text check (char_length(quantity_label) <= 80),
  destination_country text check (char_length(destination_country) <= 80),
  incoterm text check (char_length(incoterm) <= 20),
  shipment_month text check (shipment_month ~ '^\d{4}-\d{2}$'),
  target_price_label text check (char_length(target_price_label) <= 80),
  certifications text check (char_length(certifications) <= 300),
  frequency text check (char_length(frequency) <= 40),
  clarification text check (char_length(clarification) <= 1000),
  published_at timestamptz,
  expires_at timestamptz,
  reviewed_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists rfq_board_posts_feed_idx on public.rfq_board_posts (status, published_at desc);

-- Phản hồi của nhà cung cấp: "Muốn báo giá" (mỗi NCC một lần mỗi bài) hoặc câu hỏi gửi Vexim.
-- Riêng tư: nhà cung cấp khác chỉ thấy số lượt quan tâm.
create table if not exists public.rfq_board_responses (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.rfq_board_posts(id) on delete cascade,
  supplier_id uuid not null references public.suppliers(id) on delete cascade,
  kind text not null check (kind in ('interest','question')),
  product_id uuid,
  price_note text check (char_length(price_note) <= 200),
  capacity_note text check (char_length(capacity_note) <= 200),
  note text check (char_length(note) <= 1000),
  match_id uuid,
  handled_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists rfq_board_responses_one_interest
  on public.rfq_board_responses (post_id, supplier_id) where kind = 'interest';
create index if not exists rfq_board_responses_supplier_idx on public.rfq_board_responses (supplier_id, created_at desc);

-- Nhận email theo ngành hàng. Không có dòng = theo mặc định (ngành hàng trong hồ sơ là bật).
create table if not exists public.supplier_board_follows (
  supplier_id uuid not null references public.suppliers(id) on delete cascade,
  category_slug text not null,
  enabled boolean not null,
  updated_at timestamptz not null default now(),
  primary key (supplier_id, category_slug)
);

-- Tối đa một email mỗi nhà cung cấp mỗi ngày: giữ chỗ trước khi gửi để chạy lại không gửi trùng.
create table if not exists public.rfq_board_digests (
  supplier_id uuid not null references public.suppliers(id) on delete cascade,
  digest_date date not null,
  post_ids uuid[] not null default '{}',
  status text not null default 'claimed' check (status in ('claimed','sent','failed')),
  created_at timestamptz not null default now(),
  primary key (supplier_id, digest_date)
);

-- Hộp "Yêu cầu tìm nguồn" cũng hỏi đồng ý đăng bảng; giữ lại để mang sang RFQ khi nhân viên bắt đầu ghép.
alter table public.sourcing_requests add column if not exists board_opt_in_at timestamptz;

alter table public.rfq_board_posts enable row level security;
alter table public.rfq_board_responses enable row level security;
alter table public.supplier_board_follows enable row level security;
alter table public.rfq_board_digests enable row level security;
revoke all on public.rfq_board_posts, public.rfq_board_responses, public.supplier_board_follows, public.rfq_board_digests
  from public, anon, authenticated;
grant select, insert, update, delete on public.rfq_board_posts, public.rfq_board_responses,
  public.supplier_board_follows, public.rfq_board_digests to service_role;

commit;
