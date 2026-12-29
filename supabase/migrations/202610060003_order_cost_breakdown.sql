alter table public.order_items
    add column supplier_postage_ex_gst_cents integer
        check (supplier_postage_ex_gst_cents between 0 and supplier_cost_ex_gst_cents),
    add column supplier_postage_gst_cents integer
        check (supplier_postage_gst_cents between 0 and supplier_cost_gst_cents);

alter table public.orders
    add column stripe_fee_cents integer check (stripe_fee_cents >= 0);
