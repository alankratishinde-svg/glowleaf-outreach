-- One provider email is one reply, even when the webhook is retried under a new event id.
create unique index if not exists inbound_email_id_key on inbound (email_id) where email_id is not null;
