create or replace function public.record_invoice_payment(
  p_invoice_id uuid,
  p_transaction_type text,
  p_payment_method text,
  p_status text,
  p_amount numeric,
  p_currency text,
  p_external_reference text default null,
  p_notes text default '',
  p_recorded_by uuid default null
) returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_invoice public.invoices%rowtype;
  v_transaction public.payment_transactions%rowtype;
  v_net_paid numeric(14,2);
begin
  if p_transaction_type not in ('payment','refund') then raise exception 'Invalid transaction type'; end if;
  if p_payment_method not in ('cash','bank_transfer','wave','afrimoney','aps','card','other') then raise exception 'Invalid payment method'; end if;
  if p_status not in ('pending','confirmed','failed') then raise exception 'Invalid transaction status'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Amount must be greater than zero'; end if;

  select * into v_invoice from public.invoices where id = p_invoice_id for update;
  if not found then raise exception 'Invoice not found'; end if;
  if p_currency <> v_invoice.currency then raise exception 'Transaction currency must match invoice currency'; end if;
  if v_invoice.status = 'void' then raise exception 'Cannot record transactions against a void invoice'; end if;

  select coalesce(sum(case
    when transaction_type = 'payment' and status = 'confirmed' then amount
    when transaction_type = 'refund' and status = 'confirmed' then -amount
    else 0 end),0)
  into v_net_paid from public.payment_transactions where invoice_id = p_invoice_id;

  if p_status = 'confirmed' and p_transaction_type = 'payment' and v_net_paid + p_amount > v_invoice.total_amount then
    raise exception 'Payment exceeds the outstanding invoice balance';
  end if;
  if p_status = 'confirmed' and p_transaction_type = 'refund' and p_amount > v_net_paid then
    raise exception 'Refund exceeds the net confirmed payments';
  end if;

  insert into public.payment_transactions (
    invoice_id, transaction_type, payment_method, status, amount,
    currency, external_reference, notes, recorded_by
  ) values (
    p_invoice_id, p_transaction_type, p_payment_method, p_status, p_amount,
    p_currency, nullif(btrim(p_external_reference),''), coalesce(p_notes,''), p_recorded_by
  ) returning * into v_transaction;

  if p_status = 'confirmed' then
    if p_transaction_type = 'payment' then v_net_paid := v_net_paid + p_amount;
    else v_net_paid := v_net_paid - p_amount;
    end if;
    update public.invoices
    set status = case
      when v_net_paid >= total_amount then 'paid'
      when v_net_paid > 0 then 'partially_paid'
      when due_date is not null and due_date < current_date then 'overdue'
      when status = 'draft' then 'draft'
      else 'sent'
    end,
    updated_at = now()
    where id = p_invoice_id
    returning * into v_invoice;
  end if;

  return jsonb_build_object('transaction',to_jsonb(v_transaction),'invoice',to_jsonb(v_invoice),
    'net_paid',v_net_paid,'balance_due',greatest(v_invoice.total_amount-v_net_paid,0));
end;
$$;
revoke all on function public.record_invoice_payment(uuid,text,text,text,numeric,text,text,text,uuid) from public, anon, authenticated;
grant execute on function public.record_invoice_payment(uuid,text,text,text,numeric,text,text,text,uuid) to service_role;
