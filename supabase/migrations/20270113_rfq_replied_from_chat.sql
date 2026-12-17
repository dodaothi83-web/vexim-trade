-- Nhà cung cấp đã nhắn người mua trong cuộc chat của RFQ: lời mời coi như đã phản hồi.
-- Từ nay lib/chat/service.ts ghi mốc này khi nhà cung cấp gửi tin; bản này điền cho các cuộc chat cũ.
update rfq_matches m
set supplier_replied_at = first_reply.at
from (
  select c.rfq_id, c.supplier_id, min(cm.created_at) as at
  from chat_conversations c
  join chat_messages cm on cm.conversation_id = c.id and cm.sender = 'supplier'
  where c.rfq_id is not null
  group by c.rfq_id, c.supplier_id
) first_reply
where m.rfq_id = first_reply.rfq_id
  and m.supplier_id = first_reply.supplier_id
  and m.supplier_replied_at is null;
