update public.supplier_catalog_products
set
    supplier_model = coalesce(nullif(trim(supplier_product_name), ''), supplier_product_id),
    updated_at = now()
where nullif(trim(supplier_model), '') is null;
