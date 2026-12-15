-- RFQ chung theo chính sách mở (rfq_open_v1): mỗi cặp người mua + nhà cung cấp có một cuộc trò
-- chuyện riêng cho từng RFQ chung, ngoài cuộc chung sẵn có. Ứng dụng dùng rfq_id để giữ người mua ẩn
-- danh và chặn tin có liên hệ cho tới khi người mua chia sẻ liên hệ với nhà cung cấp đó (cuộc chung
-- hiện tên công ty, nên không được dùng cho RFQ chung). Không đổi dữ liệu cũ: mọi cuộc hiện có có
-- rfq_id null và vẫn là cuộc chung duy nhất của cặp đó.
alter table public.chat_conversations
  add column if not exists rfq_id uuid null references public.rfqs(id) on delete cascade;

drop index if exists public.chat_conversations_pair_key;
create unique index if not exists chat_conversations_pair_key
  on public.chat_conversations (buyer_email, supplier_id) where rfq_id is null;
create unique index if not exists chat_conversations_rfq_pair_key
  on public.chat_conversations (buyer_email, supplier_id, rfq_id) where rfq_id is not null;
