-- Trust-execution institutional authority binding (Launchpad source revision parity with sovereign slice).

alter table public.partner_launchpad_applications
  add column if not exists authority_source_revision timestamptz;