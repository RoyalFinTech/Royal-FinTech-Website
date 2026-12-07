create index if not exists projects_created_by_idx on public.projects(created_by) where created_by is not null;
create index if not exists invoices_created_by_idx on public.invoices(created_by) where created_by is not null;
create index if not exists payment_transactions_recorded_by_idx on public.payment_transactions(recorded_by) where recorded_by is not null;
