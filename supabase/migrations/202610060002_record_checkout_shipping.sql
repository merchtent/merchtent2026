do $migration$
declare
    original_definition text := pg_get_functiondef('public.process_stripe_checkout_order(jsonb,jsonb)'::regprocedure);
    updated_definition text;
begin
    if position('total_cents, currency, shipping_method, voucher_code' in original_definition) = 0
       or position('coalesce((p_session->>''subtotal_cents'')::integer, 0),' in original_definition) = 0
       or position('subtotal_cents = excluded.subtotal_cents,' in original_definition) = 0 then
        raise exception 'Unexpected checkout order function definition';
    end if;

    -- The webhook passes Stripe's pre-discount subtotal and only merchandise items.
    updated_definition := replace(original_definition,
        'total_cents, currency, shipping_method, voucher_code',
        'shipping_cents, total_cents, currency, shipping_method, voucher_code');
    updated_definition := replace(updated_definition,
        'coalesce((p_session->>''subtotal_cents'')::integer, 0),',
        '(select coalesce(sum((item->>''qty'')::integer * (item->>''unit_price_cents'')::integer), 0)::integer from jsonb_array_elements(p_items) as items(item)),
        greatest(coalesce((p_session->>''subtotal_cents'')::integer, 0) -
            (select coalesce(sum((item->>''qty'')::integer * (item->>''unit_price_cents'')::integer), 0)::integer from jsonb_array_elements(p_items) as items(item)), 0),');
    updated_definition := replace(updated_definition,
        'subtotal_cents = excluded.subtotal_cents,',
        'subtotal_cents = excluded.subtotal_cents,
           shipping_cents = excluded.shipping_cents,');
    execute updated_definition;
end
$migration$;

update public.orders
set subtotal_cents = 3900, shipping_cents = 1700
where order_number = 'MT-000001'
  and subtotal_cents = 5600
  and shipping_cents = 0
  and total_cents = 5600
  and currency = 'AUD';
